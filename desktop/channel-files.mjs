import path from 'node:path';import https from 'node:https';
import {createReadStream,createWriteStream,existsSync,mkdirSync,readFileSync,renameSync,unlinkSync,linkSync,readdirSync,openSync,writeSync,writeFileSync,closeSync,rmSync,statSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';import {Transform} from 'node:stream';import {pipeline} from 'node:stream/promises';import {noLinks,within} from './storage-location.mjs';
import {localUser,ensureRemote} from './accounts.mjs';
import {groupAllows} from '../lib/channel-groups.mjs';
import {ChannelAttachmentLocations} from './channel-attachment-locations.mjs';
import {AttachmentPreviews} from './attachment-previews.mjs';
import {videoFormat} from '../lib/attachment-kind.mjs';
import {archiveRequestLocation} from './channel-archives.mjs';
import {sourceId} from './channel-file-sources.mjs';
import {requireFileQuota,requireUploadRate} from '../lib/channel-storage.mjs';
import {CHANNEL_RELAY_TIME,ChannelTransferRates,checkUploadSpace,checkUploadSpaceInPool,diskSpace} from './channel-retention.mjs';
export const FILE_LIMIT=null,FILE_LIFETIME=7*86400000;
const IMAGE_DRAFT_LIFETIME=60*60*1000;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MAX_FOLDER_DEPTH=12,MAX_SUBFOLDERS=200;
const PROFILE_FILENAME='tongpin-room-profile-v1-'+'[a-f0-9-]'.repeat(36)+'.json';
const profileName=new RegExp('^'+PROFILE_FILENAME.replace('.json','\\.json')+'$');
const sourceIP=req=>req.p2pIngress?'p2p':req.socket.remoteAddress||'';
const error=(message,status=400)=>Object.assign(Error(message),{status});
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value))};
const imageType=b=>b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':/^GIF8[79]a/.test(b.toString('ascii',0,6))?'image/gif':b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'image/webp':b.toString('ascii',0,2)==='BM'?'image/bmp':null;
const safeName=s=>Array.from(String(s||'附件').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')).slice(0,140).join('').replace(/[. ]+$/g,'')||'附件';
export class ChannelFiles{
 constructor(service,location){this.service=service;this.location=location;this.root=location.root;this.db=service.db;this.archives=new Map();this.pendingFlush=new Set();this.active=new Map();this.quotaReservations=new Map();this.transferRates=new ChannelTransferRates();this.tasks=new Set();this.requests=new Set();this.deleting=new Set();this.uploadLocations=new ChannelAttachmentLocations(this.db,this.root);this.previews=new AttachmentPreviews(service);this.sweep();for(const room of this.db.prepare('SELECT * FROM rooms ORDER BY created,id').iterate()){const folder=this.ensure(room.id);for(const name of readdirSync(folder.files))if(/^\.upload-[a-f0-9-]{36}\.part$/.test(name))try{unlinkSync(noLinks(this.root,path.join(folder.files,name)))}catch{}this.flush(room.id)}this.uploadLocations.startup();this.uploadLocations.collectDeleted();this.sweep();this.timer=setInterval(()=>{try{this.sweep();this.uploadLocations.collectDeleted();void this.purgeRecalledBytes()}catch{}},60000);this.timer.unref();}
 user(cookie){const token=String(cookie||'').match(/(?:^|;\s*)tp_session=([^;]+)/)?.[1];if(!token)throw error('请先登录',401);const user=this.db.prepare('SELECT u.id,u.name,u.avatar FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?').get(createHash('sha256').update(token).digest('hex'),Date.now());if(!user)throw error('登录已失效，请重新登录',401);return user}
 access(user,id,external=false,ip=''){const room=this.db.prepare('SELECT r.*,m.role FROM rooms r JOIN members m ON m.room_id=r.id WHERE r.id=? AND m.user_id=?').get(String(id),user.id);if(!room)throw error('你没有这个频道的访问权限',403);if(external&&room.network_mode==='lan'&&!this.service.isLocalNetwork(ip))throw error('此频道仅限局域网',403);return room}
 ensure(id){const room=this.db.prepare('SELECT id,name FROM rooms WHERE id=?').get(id);if(!room)throw error('频道已删除',410);let row=this.db.prepare('SELECT * FROM channel_storage WHERE room_id=?').get(id);if(!row){this.db.prepare('INSERT INTO channel_storage(room_id) VALUES(?) ON CONFLICT(room_id) DO NOTHING').run(id);row=this.db.prepare('SELECT * FROM channel_storage WHERE room_id=?').get(id)}if(!row.folder){row.folder='频道'+String(row.ordinal).padStart(4,'0')+'（'+safeName(room.name).slice(0,40)+'）';this.db.prepare('UPDATE channel_storage SET folder=? WHERE room_id=?').run(row.folder,id)}const folder=noLinks(this.root,path.join(this.root,row.folder));mkdirSync(noLinks(this.root,path.join(folder,'聊天记录')),{recursive:true});mkdirSync(noLinks(this.root,path.join(folder,'频道文件')),{recursive:true});return{folder,files:path.join(folder,'频道文件'),chat:path.join(folder,'聊天记录','聊天记录.jsonl')};}
 attachmentPath(file){
  if(file.source_on_sender)return null;
  if(!file.location_id)return noLinks(this.root,path.join(this.root,file.relative_path));
  const dir=this.uploadLocations.directory(file.room_id,file.location_id);
  return noLinks(dir,path.join(dir,file.id+'_'+safeName(file.name)));
 }
 storagePolicy(room){
  const stored=this.db.prepare('SELECT retention mode,file_quota quota,file_origin origin,upload_kbps,archive_id archiveID FROM channel_storage WHERE room_id=?').get(room);
  const mode=stored?.mode||'server';
  const localOrigin=stored?.origin||(this.service.dedicated?'host':'sender');
  const origin=mode==='local'?'sender':stored?.archiveID?'archive':localOrigin;
  return {mode,origin,localOrigin,archiveID:stored?.archiveID||'',quota:stored?.quota||0,rate:(stored?.upload_kbps||512)*1024};
 }
 limitTransfer(room,rate=this.storagePolicy(room).rate){
  return this.transferRates.limit(room,rate);
 }
 channelRetention(room){return this.storagePolicy(room).mode}
 fileUsage(room){
  const {quota}=this.storagePolicy(room);
  const {used,count}=this.db.prepare(`SELECT COALESCE(SUM(size),0) used,COUNT(CASE WHEN draft_id='' THEN 1 END) count
   FROM attachments WHERE room_id=? AND deleted=0 AND (permanent=1 OR expires>?)`).get(room,Date.now());
  const archive=this.db.prepare('SELECT COALESCE(SUM(size),0) used,COUNT(*) count FROM channel_archive_objects WHERE room_id=? AND expires>?').get(room,Date.now());
  const total=used+archive.used;
  return {quota,used:total,count:count+archive.count,remaining:quota?Math.max(0,quota-total):null};
 }
 reserveUpload(room,add=0){
  const reserved=this.quotaReservations.get(room)||0;
  if(this.storagePolicy(room).quota){
   const {quota,used}=this.fileUsage(room);
   if(used+reserved+add>quota)throw Object.assign(error('群文件空间已满，请清理群文件后再试',507),{code:'CHANNEL_FILES_FULL'});
  }
  if(reserved+add>0)this.quotaReservations.set(room,reserved+add);
 }
 releaseUpload(room,bytes){
  const remaining=(this.quotaReservations.get(room)||0)-bytes;
  if(remaining>0)this.quotaReservations.set(room,remaining);else this.quotaReservations.delete(room);
 }

 dataDisk(){return diskSpace(this.root)}
 retentionStatus(room,details=false){
  const {mode,origin,localOrigin,archiveID,rate}=this.storagePolicy(room);
  const records=diskSpace(this.root);
  let attachments;
  try{attachments=diskSpace(this.uploadDirectory(room).folder)}catch{attachments={available:false,low:false,free:null,total:null}}
  const chatDays=this.db.prepare('SELECT chat_days FROM channel_storage WHERE room_id=?').get(room)?.chat_days??this.service.maintenance?.value.chatDays??15;
  return {mode,origin,localOrigin,chatDays,archiveConfigured:!!archiveID,uploadKBps:rate/1024,usage:this.fileUsage(room),relayMinutes:CHANNEL_RELAY_TIME/60000,low:records.low||attachments.low,
   ...(details?{records,attachments,path:attachments.available?this.uploadDirectory(room).folder:'',dedicated:!!this.service.dedicated}:{})};
 }
 setRetention(room,{mode,fileQuotaBytes,fileUploadKBps,fileOrigin,fileLocalPath,archiveCode,chatDays}){
  if(chatDays!==undefined&&![0,15,30].includes(chatDays))throw error('聊天记录保留时间无效');
  if(mode!==undefined&&!['server','local'].includes(mode))throw error('频道保存方式无效');
  if(fileOrigin!==undefined&&!['host','sender'].includes(fileOrigin))throw error('原件保存方式无效');
  const quota=fileQuotaBytes===undefined?null:requireFileQuota(fileQuotaBytes);
  const rate=fileUploadKBps===undefined?null:requireUploadRate(fileUploadKBps);
  this.ensure(room);
  if(chatDays!==undefined)this.db.prepare('UPDATE channel_storage SET chat_days=? WHERE room_id=?').run(chatDays,room);
  const archive=archiveCode===undefined?null:this.service.channelArchives.configure(room,archiveCode);
  if(fileLocalPath)this.uploadLocations.configure(room,fileLocalPath);
  this.db.prepare('UPDATE channel_storage SET retention=COALESCE(?,retention),file_quota=COALESCE(?,file_quota),upload_kbps=COALESCE(?,upload_kbps),file_origin=COALESCE(?,file_origin),archive_id=COALESCE(?,archive_id) WHERE room_id=?')
   .run(mode??null,quota,rate,fileOrigin??null,archive,room);
  return this.retentionStatus(room,true);
 }
 archiveTarget(file){
  const target=this.service.channelArchives.binding(file.archive_id,file.room_id);
  if(!target)throw error('该原件的独立文件存储入口已不可用',503);
  return target;
 }
 archivePlan(req,u,user,body,external){
  const room=u.searchParams.get('room');
  this.access(user,room,external,sourceIP(req));
  this.textGroup(room,u.searchParams.get('group'),user);
  req.checkPolicy?.();
  const {origin,archiveID,rate}=this.storagePolicy(room),{id,size,sha256,mime}=body||{};
  if(origin!=='archive'||!sourceId.test(id)||!Number.isSafeInteger(size)||size<0||!/^[a-f0-9]{64}$/.test(sha256))
   throw error('独立文件存储设置已变化，请重试',409);
  this.reserveUpload(room,size);this.releaseUpload(room,size);
  const target=this.archiveTarget({archive_id:archiveID,room_id:room});
  return {url:archiveRequestLocation(target,{action:'put',id,size,sha256,rate}),fp:target.fp,size,mime,name:safeName(u.searchParams.get('name'))};
 }
 async archived(req,res,file,action,external,kind='',filename=''){
  const target=this.archiveTarget(file),location=archiveRequestLocation(target,{action,id:file.id,kind});
  if(external){
   res.writeHead(307,{Location:location,'X-Tongpin-Archive-Fp':target.fp,'Cache-Control':'no-store',...(filename?{'Content-Disposition':filename}:{})});res.end();return;
  }
  await this.service.channelArchives.get(req,res,location,target.fp,filename);
 }
 storeAttachment(file,temporary,destination){
  // Identical immutable uploads in the same channel directory can share disk blocks.
  const previous=this.db.prepare(`SELECT * FROM attachments WHERE room_id=? AND location_id=? AND sha256=? AND size=?
   AND draft_id='' AND deleted=0 AND source_on_sender=0 AND (permanent=1 OR expires>?) ORDER BY created DESC LIMIT 1`).get(file.room_id,file.location_id,file.sha256,file.size,Date.now());
  if(previous)try{linkSync(this.attachmentPath(previous),destination);unlinkSync(temporary);return}catch(e){
   if(e.code==='EEXIST')throw e;
   if(existsSync(destination))unlinkSync(destination);
  }
  renameSync(temporary,destination);
 }
 uploadDirectory(room){
  const id=this.uploadLocations.active(room);
  return {id,folder:id?this.uploadLocations.directory(room,id):this.ensure(room).files};
 }
 async moveFile(req,user,external){
  let body;try{body=JSON.parse((await this.service.body(req,4096)).toString())}catch{throw error('文件移动参数无效')}
  const {id,folder,from}=body||{};
  if(typeof id!=='string'||typeof folder!=='string'||typeof from!=='string')throw error('文件移动参数无效');
  const file=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(id);
  if(!file)throw error('文件不存在',404);
  const room=this.access(user,file.room_id,external,(req.p2pIngress?'p2p':req.socket.remoteAddress||''));
  this.textGroup(file.room_id,file.group_id,user);
  if(room.status!=='active'||this.deleting.has(file.room_id))throw error('频道已停止，不能移动文件',410);
  const info=this.describe(file,user);
  if(!info.canManage)throw error('没有权限移动此文件',403);
  if(!info.available)throw error('文件已过期或删除，不能移动',410);
  if(file.folder_id!==from)throw error('文件位置已经改变，请刷新后重试',409);
  this.folderTrail(file.room_id,file.group_id,folder);
  if(file.folder_id!==folder)this.db.prepare('UPDATE attachments SET folder_id=? WHERE id=?').run(folder,file.id);
  return {file:{...info,folder_id:folder}};
 }
 scheduleFlush(id){
  if(this.closing)return;
  this.pendingFlush.add(id);
  if(!this.archiveTimer){
   this.archiveTimer=setTimeout(()=>this.drainArchive(),350);
   this.archiveTimer.unref();
  }
 }
 drainArchive(){
  this.archiveTimer=null;
  const next=this.pendingFlush.values().next().value;
  if(!next)return;
  this.pendingFlush.delete(next);
  try{this.flush(next)}catch{this.archiveError='聊天记录归档暂未写入，数据库记录仍已保存'}
  if(this.pendingFlush.size){this.archiveTimer=setTimeout(()=>this.drainArchive(),25);this.archiveTimer.unref()}
 }
 flush(id){
  if(this.rebuilding?.has(id)||!this.db.prepare('SELECT 1 FROM rooms WHERE id=?').get(id))return;
  const {chat}=this.ensure(id),first=!this.archives.has(id),file=first?chat+'.rebuild':chat;
  const fd=openSync(file,first?'w':'a'),batch=[];
  let cursor=this.archives.get(id)||0,batchBytes=0;
  try{
   for(const event of this.db.prepare("SELECT e.id,e.room_id,e.group_id,e.user_id,u.name,e.type,e.data,e.created FROM events e JOIN users u ON u.id=e.user_id WHERE e.room_id=? AND e.type IN ('message','file-update','message-update') AND e.relay_until=0 AND e.id>? ORDER BY e.id").iterate(id,cursor)){
    const line=JSON.stringify({...event,data:JSON.parse(event.data)})+'\n';
    if(this.service.windowsServerIO){
     batch.push(line);batchBytes+=Buffer.byteLength(line);
     if(batchBytes>=256*1024){writeFileSync(fd,batch.join(''));batch.length=0;batchBytes=0;}
    }else writeSync(fd,line);
    cursor=event.id;
   }
   if(batch.length)writeFileSync(fd,batch.join(''));
  }finally{closeSync(fd);}
  if(first)renameSync(file,chat);
  this.archives.set(id,cursor);
 }
 describe(file,user){const available=!file.deleted&&(!!file.permanent||file.expires>Date.now());let room;try{room=this.access(user,file.room_id)}catch{}return{id:file.id,room_id:file.room_id,group_id:file.group_id||'',folder_id:file.folder_id||'',room_name:file.room_name||room?.name||'',user_id:file.user_id,name:file.removed_reason==='recalled'?'已撤回的文件':file.name,mime:file.mime,size:file.size,created:file.created,expires:file.expires,permanent:!!file.permanent,...(file.relay_until?{relay:true}:{}),...(file.source_on_sender?{senderSource:true,senderPreview:!!file.source_thumb,archived:!!file.archive_id}:{}),available,removedReason:file.removed_reason||null,canRecall:available&&file.user_id===user.id&&Date.now()<=file.created+180000,recallUntil:file.user_id===user.id?file.created+180000:null,image:file.mime.startsWith('image/')&&file.removed_reason!=='recalled',video:!!videoFormat(file.name)&&!file.mime.startsWith('image/'),url:'/api/files/'+file.id,canManage:!!room&&(file.user_id===user.id||room.owner===user.id||room.role==='admin')};}
 hydrate(value,cookie){let user;try{user=this.user(cookie)}catch{return value}const hydrate=event=>{if(event?.type==='file-update'){const file=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(event.data?.id);if(file)event.data=this.describe(file,user)}if(event?.data?.attachments)event.data.attachments=event.data.attachments.map(item=>{const file=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(item.id);return file?this.describe(file,user):{...item,available:false}});return event};for(const key of ['history','events','messages'])if(Array.isArray(value[key]))value[key]=value[key].map(hydrate);return value;}
 emit(room,event){for(const ws of this.service.clients)if(ws.readyState===1&&ws.peer.room_id===room&&ws.peer.voice_group===(event.group_id||'')){ const user={id:ws.peer.user_id};let payload=event;if(event.type==='file-update'){const row=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(event.data.id);if(row)payload={...event,data:this.describe(row,user)}}else if(event.data?.attachments)payload={...event,data:{...event.data,attachments:event.data.attachments.map(f=>this.describe(this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(f.id),user))}};try{ws.send(JSON.stringify({type:'event',event:payload}))}catch{ws.terminate()}}}

 textGroup(room,value,user){
  if(!value)return '';
  const group=this.db.prepare(`SELECT g.id,${groupAllows('g','m.user_id','m.role','r.owner')} allowed FROM channel_groups g JOIN rooms r ON r.id=g.room_id JOIN members m ON m.room_id=r.id WHERE g.room_id=? AND g.id=? AND g.kind='text' AND m.user_id=?`).get(room,value,user.id);
  if(!group)throw error('这个分组已删除或不属于当前频道',404);
  if(!group.allowed)throw error('权限不足，请申请进入这个分组',403);
  return group.id;
 }
 folderTrail(room,group,id){
  if(!id)return [];
  const trail=[],find=this.db.prepare('SELECT id,name,parent_id FROM channel_file_folders WHERE room_id=? AND group_id=? AND id=?');
  while(id){
   if(trail.length>=MAX_FOLDER_DEPTH||!(/^[a-f0-9-]{36}$/).test(id))throw error('文件夹不存在或不可用',404);
   const folder=find.get(room,group,id);
   if(!folder)throw error('文件夹不存在或不可用',404);
   trail.push({id:folder.id,name:folder.name});id=folder.parent_id;
  }
  return trail.reverse();
 }
 async createFolder(req,u,user,external){
  const raw=await this.service.body(req,4096);
  let body;try{body=JSON.parse(raw.toString())}catch{throw error('请输入有效的文件夹名称（最多 64 字）')}
  const room=u.searchParams.get('room'),channel=this.access(user,room,external,(req.p2pIngress?'p2p':req.socket.remoteAddress||''));
  if(channel.status!=='active')throw error('频道已停止，不能新建文件夹',410);
  const group=this.textGroup(room,u.searchParams.get('group'),user),parent=u.searchParams.get('folder')||'';
  const name=typeof body?.name==='string'?body.name.trim().normalize('NFC'):'';
  if(!name||Array.from(name).length>64||name==='.'||name==='..'||/[<>:"/\\|?*\x00-\x1f\x7f]/.test(name))throw error('请输入有效的文件夹名称（最多 64 字）');
  if(this.folderTrail(room,group,parent).length>=MAX_FOLDER_DEPTH)throw error('文件夹层级已达上限',409);
  const count=this.db.prepare('SELECT COUNT(*) n FROM channel_file_folders WHERE room_id=? AND group_id=? AND parent_id=?').get(room,group,parent).n;
  if(count>=MAX_SUBFOLDERS)throw error('当前目录的文件夹数量已达上限',409);
  const folder={id:randomUUID(),name};
  const saved=this.db.prepare('INSERT INTO channel_file_folders(id,room_id,group_id,parent_id,name,user_id,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(room_id,group_id,parent_id,name) DO NOTHING').run(folder.id,room,group,parent,name,user.id,Date.now());
  if(!saved.changes)throw error('当前目录已有同名文件夹',409);
  return {folder};
 }
 list(req,u,user,external){
  const id=u.searchParams.get('room'),ip=(req.p2pIngress?'p2p':req.socket.remoteAddress||'');
  if(id)this.access(user,id,external,ip);
  const group=this.textGroup(id,u.searchParams.get('group'),user);
  const folder=u.searchParams.get('folder'),browse=!!id&&folder!==null;
  if(folder&&!id)throw error('请先选择频道');
  const trail=browse?this.folderTrail(id,group,folder):undefined;
  const now=Date.now(),query=(u.searchParams.get('q')||'').slice(0,100);
  const cursor=(u.searchParams.get('cursor')||'').match(/^(\d{1,16})_([a-f0-9-]{36})$/);
  const where=`FROM attachments a JOIN rooms r ON r.id=a.room_id JOIN members m ON m.room_id=r.id LEFT JOIN users u ON u.id=a.user_id
   WHERE m.user_id=? AND a.group_id=?${id?' AND a.room_id=?':''}${browse?` AND a.folder_id=? AND a.name NOT GLOB '${PROFILE_FILENAME}'`:''}
   AND a.draft_id='' AND a.deleted=0 AND (a.permanent=1 OR a.expires>?)`;
  const params=[user.id,group,...(id?[id]:[]),...(browse?[folder]:[]),now];
  const rows=this.db.prepare(`SELECT a.*,r.name room_name,u.name uploaded_by ${where} AND instr(lower(a.name),lower(?))>0
   ${cursor?'AND (a.created<? OR (a.created=? AND a.id<?))':''} ORDER BY a.created DESC,a.id DESC LIMIT 201`)
   .all(...params,query,...(cursor?[Number(cursor[1]),Number(cursor[1]),cursor[2]]:[]));
  const page=rows.slice(0,200),last=page.at(-1);
  const files=page.filter(file=>{
   if(!external||id)return true;
   try{this.access(user,file.room_id,true,ip);return true}catch{return false}
  }).map(file=>({...this.describe(file,user),uploadedBy:file.uploaded_by}));
  const result={files,next:rows.length>200?last.created+'_'+last.id:null,maxBytes:FILE_LIMIT,canMove:true,...(id?{storage:this.retentionStatus(id)}:{})};
  if(!browse||cursor)return result;
  const folders=this.db.prepare(`SELECT f.id,f.name,f.created,u.name AS createdBy,
   (SELECT COUNT(*) FROM attachments a WHERE a.room_id=f.room_id AND a.group_id=f.group_id AND a.folder_id=f.id AND a.draft_id='' AND a.deleted=0 AND (a.permanent=1 OR a.expires>?)) AS count
   FROM channel_file_folders f LEFT JOIN users u ON u.id=f.user_id WHERE f.room_id=? AND f.group_id=? AND f.parent_id=? AND instr(lower(f.name),lower(?))>0
   ORDER BY f.created DESC,f.id DESC LIMIT ?`).all(now,id,group,folder,query,MAX_SUBFOLDERS);
  const totals=this.db.prepare(`SELECT COUNT(*) count,COALESCE(SUM(a.size),0) bytes ${where}`).get(...params);
  return {...result,folders,trail,totals};
 }
 async handle(req,res,cookie,external=false){
  try{const u=new URL(req.url,'https://tongpin.local'),user=this.user(cookie);
   const room=u.searchParams.get('room');
   if(u.pathname==='/api/files/source-mode'&&req.method==='GET'){
    this.access(user,room,external,sourceIP(req));json(res,200,this.retentionStatus(room));return;
   }
   if(u.pathname==='/api/files/source-prepare'&&req.method==='POST'){
    const body=JSON.parse((await this.service.body(req,20000)).toString());
    json(res,200,this.archivePlan(req,u,user,body,external));return;
   }
   if(u.pathname==='/api/files/source'&&req.method==='POST'){
    const body=JSON.parse((await this.service.body(req,20000)).toString());
    json(res,200,await this.addSource(req,u,user,body,external));return;
   }
   if(u.pathname==='/api/files/source-requests'&&req.method==='GET'){
    this.access(user,room,external,sourceIP(req));
    json(res,200,{requests:this.service.fileSources.waiting(room,user.id)});return;
   }
   if(u.pathname==='/api/files/source-reply'&&req.method==='POST'){
    this.access(user,room,external,sourceIP(req));req.checkPolicy?.();
    await this.service.fileSources.reply(req,u.searchParams.get('job'),room,user.id);
    json(res,200,{ok:true});return;
   }
   if(u.pathname==='/api/files/upload'&&req.method==='POST'){const task=this.upload(req,res,u,user,external);this.tasks.add(task);try{await task}finally{this.tasks.delete(task)}return}
   if(u.pathname==='/api/files/list'&&req.method==='GET'){this.sweep();json(res,200,this.list(req,u,user,external));return}
   if(u.pathname==='/api/files/folder'&&req.method==='POST'){json(res,200,await this.createFolder(req,u,user,external));return}
   if(u.pathname==='/api/files/move'&&req.method==='POST'){json(res,200,await this.moveFile(req,user,external));return}
   if(['/api/files/recall','/api/files/delete'].includes(u.pathname)&&req.method==='POST'){const body=JSON.parse((await this.service.body(req)).toString()),file=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(String(body.id));if(!file)throw error('文件不存在',404);this.access(user,file.room_id,external,(req.p2pIngress?'p2p':req.socket.remoteAddress||''));this.textGroup(file.room_id,file.group_id,user);const info=this.describe(file,user),recall=u.pathname.endsWith('/recall');if(recall?(file.user_id!==user.id):!info.canManage)throw error(recall?'只能撤回自己发送的文件':'仅上传者、房主或管理员可删除文件',403);if(recall&&Date.now()>file.created+180000)throw error('文件发送已超过三分钟，不能撤回',409);if(!info.available)throw error('文件已经过期、撤回或删除',410);const updated={...file,deleted:1,removed_reason:recall?'recalled':'deleted'},meta=this.describe(updated,user);this.db.exec('BEGIN IMMEDIATE');let eventID;try{const absolute=this.attachmentPath(file);if(absolute&&existsSync(absolute))unlinkSync(absolute);this.db.prepare('UPDATE attachments SET deleted=1,removed_reason=? WHERE id=?').run(updated.removed_reason,file.id);if(file.event_id){const message=this.db.prepare('SELECT data FROM events WHERE id=?').get(file.event_id);if(message){const data=JSON.parse(message.data);data.attachments=(data.attachments||[]).map(item=>item.id===file.id?meta:item);this.db.prepare('UPDATE events SET data=? WHERE id=?').run(JSON.stringify(data),file.event_id)}}eventID=Number(this.db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) VALUES(?,?,?,'file-update',?,?,?)").run(file.room_id,user.id,'',JSON.stringify(meta),Date.now(),file.group_id).lastInsertRowid);this.db.exec('COMMIT')}catch(e){this.db.exec('ROLLBACK');throw e}if(file.archive_id)try{void this.service.channelArchives.remove(this.archiveTarget(file),file.id).catch(()=>{})}catch{}
   try{this.archives.delete(file.room_id);this.flush(file.room_id)}catch{this.archiveError='文件已移除，聊天归档暂未刷新'}this.emit(file.room_id,{id:eventID,room_id:file.room_id,group_id:file.group_id,user_id:user.id,peer_id:'',type:'file-update',data:meta,name:user.name,created:Date.now()});json(res,200,{file:meta});return}
   if(u.pathname==='/api/files/retention'&&req.method==='POST'){const body=JSON.parse((await this.service.body(req)).toString()),file=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(String(body.id));if(!file)throw error('文件不存在',404);this.access(user,file.room_id,external,(req.p2pIngress?'p2p':req.socket.remoteAddress||''));this.textGroup(file.room_id,file.group_id,user);const info=this.describe(file,user);if(!info.canManage)throw error('仅上传者、房主或管理员可以更改保存期限',403);if(!info.available)throw error('文件已过期或删除，不能恢复',410);if(file.relay_until)throw error('此频道的附件只临时中转，请下载到本机保留',409);if(file.source_on_sender)throw error('原件保存在发送者电脑，请下载到本机长期保留',409);if(typeof body.permanent!=='boolean')throw error('保存选项无效');const expires=body.permanent?null:Date.now()+FILE_LIFETIME;this.db.prepare('UPDATE attachments SET permanent=?,expires=? WHERE id=?').run(body.permanent?1:0,expires,file.id);const updated=this.describe({...file,permanent:body.permanent?1:0,expires},user);if(file.event_id){const event=this.db.prepare('SELECT data FROM events WHERE id=?').get(file.event_id);if(event){const data=JSON.parse(event.data);data.attachments=(data.attachments||[]).map(item=>item.id===file.id?{...item,permanent:body.permanent,expires}:item);this.db.prepare('UPDATE events SET data=? WHERE id=?').run(JSON.stringify(data),file.event_id);}}const result=this.db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) VALUES(?,?,?,'file-update',?,?,?)").run(file.room_id,user.id,'',JSON.stringify(updated),Date.now(),file.group_id);const event={id:Number(result.lastInsertRowid),room_id:file.room_id,group_id:file.group_id,user_id:user.id,peer_id:'',type:'file-update',data:updated,name:user.name,created:Date.now()};this.flush(file.room_id);this.emit(file.room_id,event);json(res,200,{file:updated});return}
   const preview=/^\/api\/files\/([a-f0-9-]{36})\/preview\/(thumb|image|index\.m3u8|part-(\d{1,5})\.ts)$/.exec(u.pathname);
   if(preview&&['GET','HEAD'].includes(req.method)){
    const authorized=()=>{
     const file=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(preview[1]);
     if(!file)throw error('文件不存在或频道已删除',404);
     this.access(user,file.room_id,external,(req.p2pIngress?'p2p':req.socket.remoteAddress||''));this.textGroup(file.room_id,file.group_id,user);
     if(file.deleted||!file.permanent&&file.expires<=Date.now())throw error('这个文件已过期',410);
     return file;
    };
    const file=authorized();
    if(file.relay_until&&['thumb','image'].includes(preview[2]))res.setHeader('X-Tongpin-Local-Relay',String(file.relay_until));
    if(file.source_on_sender){
     if(file.archive_id&&(!file.source_thumb||!['thumb','image'].includes(preview[2]))){
      const kind=preview[2]==='index.m3u8'?'video':preview[3]!==undefined?'segment:'+preview[3]:preview[2];
      await this.archived(req,res,file,'preview',external,kind);return;
     }
     if(!file.source_thumb||!['thumb','image'].includes(preview[2]))throw error('此文件暂无小预览，请下载原件查看',404);
     res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':file.source_thumb.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
     res.end(req.method==='HEAD'?undefined:file.source_thumb);return;
    }
    const absolute=this.attachmentPath(file);
    if(!existsSync(absolute))throw error('文件已不存在',410);
    const kind=preview[2]==='index.m3u8'?'video':preview[3]!==undefined?'segment':preview[2];
    await this.previews.serve(req,res,file,absolute,kind,preview[3],authorized);return;
   }
   const match=/^\/api\/files\/([a-f0-9-]{36})$/.exec(u.pathname);
   if(match&&['GET','HEAD'].includes(req.method)){await this.download(req,res,u,user,external,match[1]);return;}
   throw error('找不到文件操作',404);
  }catch(e){if(res.destroyed||res.headersSent){res.destroy();return}json(res,e.status||500,{error:e.status?e.message:'文件操作失败，请检查保存位置和剩余空间',...(e.code?{code:e.code}:{})});}
 }
 async addSource(req,u,user,body,external){
  const room=u.searchParams.get('room'),group=this.textGroup(room,u.searchParams.get('group'),user);
  const ip=sourceIP(req),channel=this.access(user,room,external,ip);
  if(channel.status!=='active'||this.deleting.has(room))throw error('频道已停止，不能分享文件',410);
  const {origin,archiveID}=this.storagePolicy(room);
  if(!['sender','archive'].includes(origin))throw error('频道文件保存方式已变更，请重新发送',409);
  const {id,size,sha256,mime}=body||{},name=safeName(u.searchParams.get('name')),draft=u.searchParams.get('draft')||'',folder=u.searchParams.get('folder')||'';
  if(typeof id!=='string'||!sourceId.test(id)||!Number.isSafeInteger(size)||size<0||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256)
   ||typeof mime!=='string'||!['image/png','image/jpeg','image/gif','image/webp','image/bmp','application/octet-stream'].includes(mime))
   throw error('文件信息无效');
  if(draft&&(!uuid.test(draft)||folder||!mime.startsWith('image/')))throw error('图片草稿无效');
  if(folder)this.folderTrail(room,group,folder);
  req.checkPolicy?.();
  const previous=this.db.prepare('SELECT * FROM attachments WHERE id=?').get(id);
  if(previous){
   if(previous.user_id!==user.id||previous.room_id!==room||previous.group_id!==group||previous.sha256!==sha256||previous.deleted)
    throw error('文件标识已使用',409);
   const current=previous.event_id&&this.db.prepare('SELECT e.*,u.name,u.avatar FROM events e JOIN users u ON u.id=e.user_id WHERE e.id=?').get(previous.event_id);
   return {file:this.describe(previous,user),...(current?{message:{...current,data:JSON.parse(current.data)}}:{})};
  }
  if(origin==='archive'){
   await this.service.channelArchives.verify(this.archiveTarget({archive_id:archiveID,room_id:room}),id,size);
   const policy=this.storagePolicy(room);
   if(policy.origin!=='archive'||policy.archiveID!==archiveID)throw error('频道文件保存方式已变更，请重新发送',409);
   this.access(user,room,external,ip);this.textGroup(room,group,user);req.checkPolicy?.();
  }
  this.reserveUpload(room,size);
  try{
   const created=Date.now(),relayUntil=!draft&&this.channelRetention(room)==='local'?created+CHANNEL_RELAY_TIME:0;
   let thumb=null;
   if(mime.startsWith('image/')&&typeof body.thumb==='string'&&body.thumb.length<=16384){
    const decoded=Buffer.from(body.thumb,'base64');
    if(decoded.length<=12*1024&&decoded.length<=Math.max(size,4096)&&imageType(decoded)==='image/jpeg')thumb=decoded;
   }
   return this.recordUpload({id,room_id:room,group_id:group,user_id:user.id,name,mime,size,sha256,
    relative_path:'',location_id:'',folder_id:folder,created,expires:relayUntil||created+(draft?IMAGE_DRAFT_LIFETIME:FILE_LIFETIME),
    relay_until:relayUntil,permanent:0,deleted:0,source_on_sender:1,source_thumb:thumb,archive_id:origin==='archive'?archiveID:''},user,draft);
  }finally{this.releaseUpload(room,size);}
 }
 recordUpload(file,user,draft){
  const {id,room_id:room,group_id:group,folder_id:folder,location_id:location,name,mime,size,created,expires}=file;
  const meta=this.describe(file,user);
  this.db.exec('BEGIN IMMEDIATE');
  let eventID;
  try{
   this.db.prepare('INSERT INTO attachments(id,room_id,user_id,name,mime,size,sha256,relative_path,created,expires,group_id,folder_id,location_id,draft_id,relay_until,source_on_sender,source_thumb,archive_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id,room,user.id,name,mime,size,file.sha256,file.relative_path,created,expires,group,folder,location,draft,file.relay_until||0,file.source_on_sender||0,file.source_thumb||null,file.archive_id||'');
   if(!draft){
    eventID=Number(this.db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) VALUES(?,?,?,'message',?,?,?)")
     .run(room,user.id,'',JSON.stringify({text:'',attachments:[meta]}),created,group).lastInsertRowid);
    this.db.prepare('UPDATE attachments SET event_id=? WHERE id=?').run(eventID,id);
   }
   this.db.exec('COMMIT');
  }catch(error){this.db.exec('ROLLBACK');throw error;}
  if(draft)return {file:meta};
  this.scheduleFlush(room);
  const event={id:eventID,room_id:room,group_id:group,user_id:user.id,peer_id:'',type:'message',name:user.name,avatar:user.avatar,
   data:{text:'',attachments:[meta]},created,relay_until:file.relay_until||0};
  try{this.emit(room,event)}catch{}
  return {file:meta,message:event};
 }
 async download(req,res,u,user,external,id){
  const load=()=>{
   const file=this.db.prepare("SELECT * FROM attachments WHERE id=? AND draft_id=''").get(id);
   if(!file)throw error('文件不存在或频道已删除',404);
   this.access(user,file.room_id,external,sourceIP(req));
   this.textGroup(file.room_id,file.group_id,user);
   req.checkPolicy?.();
   if(file.deleted||!file.permanent&&file.expires<=Date.now())throw error('这个文件已过期',410);
   return file;
  };
  const file=load();
  let start=0,end=file.size-1,status=200;
  const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  if(req.headers.range&&!range)throw error('下载范围无效',416);
  if(range){
   start=Number(range[1]);end=range[2]?Math.min(Number(range[2]),end):end;
   if(!Number.isSafeInteger(start)||start>end)throw error('下载范围无效',416);
   status=206;
  }
  const inline=u.searchParams.get('preview')==='1'&&file.mime.startsWith('image/');
  if(inline&&file.source_on_sender)throw error('请使用图片缩略图或下载原件',403);
  const headers={'Content-Type':inline?file.mime:'application/octet-stream',
   'Content-Disposition':(inline?'inline':'attachment')+"; filename=\"attachment\"; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),
   'Content-Length':end-start+1,'Accept-Ranges':'bytes',...(status===206?{'Content-Range':'bytes '+start+'-'+end+'/'+file.size}:{}),
   'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"};
  if(file.source_on_sender){
   if(file.archive_id){
    if(req.method==='HEAD'){res.writeHead(status,headers);res.end();return;}
    await this.archived(req,res,file,'get',external,'',headers['Content-Disposition']);return;
   }
   if(req.method==='HEAD'&&!this.service.fileSources.available(file.room_id,file.user_id,file.id))throw error('原件在发送者的电脑，请等对方在此频道上线后再试',503);
   if(req.method==='HEAD'||file.size===0){res.writeHead(status,headers);res.end();return;}
   await this.service.fileSources.download(req,res,{file,user,external,ip:sourceIP(req),start,end,status,headers,validate:load});
   return;
  }
  const absolute=this.attachmentPath(file);
  if(!absolute||!existsSync(absolute))throw error('文件已不存在',410);
  res.writeHead(status,headers);
  if(req.method==='HEAD'||file.size===0){res.end();return;}
  const buffer=this.service.windowsServerIO?{highWaterMark:256*1024}:{};
  await pipeline(createReadStream(absolute,{start,end,...buffer}),res);
 }
 publishImageDraft({draft,roomId,user,group,now,data,insertMessage}){
  const {id,files}=draft||{};
  if(typeof id!=='string'||!uuid.test(id)||!Array.isArray(files)||!files.length||files.length>9
   ||files.some(file=>typeof file!=='string'||!uuid.test(file))||new Set(files).size!==files.length)throw error('图片草稿无效');
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const previous=this.db.prepare("SELECT id FROM events WHERE room_id=? AND user_id=? AND group_id=? AND image_draft=?").get(roomId,user.id,group,id);
   if(previous){this.db.exec('COMMIT');return previous;}
   const pending=this.db.prepare('SELECT * FROM attachments WHERE id=? AND room_id=? AND user_id=? AND group_id=? AND draft_id=? AND deleted=0 AND expires>?');
   const attachments=files.map(file=>pending.get(file,roomId,user.id,group,id,now));
   if(attachments.some(file=>!file))throw error('图片草稿已失效，请重试发送',409);
   const relayUntil=this.channelRetention(roomId)==='local'?now+CHANNEL_RELAY_TIME:0;
   const expires=relayUntil||now+FILE_LIFETIME;
   const message=insertMessage({...data,attachments:attachments.map(file=>this.describe({...file,created:now,expires,relay_until:relayUntil},user))},id);
   if(message){
    const publish=this.db.prepare("UPDATE attachments SET draft_id='',event_id=?,created=?,expires=?,relay_until=? WHERE id=?");
    for(const file of attachments)publish.run(message.id,now,expires,relayUntil,file.id);
   }
   this.db.exec('COMMIT');
   return message;
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 async upload(req,res,u,user,external){
  const id=u.searchParams.get('room'),room=this.access(user,id,external,(req.p2pIngress?'p2p':req.socket.remoteAddress||''));if(room.status!=='active'||this.deleting.has(id))throw error('频道已停止，不能上传',410);const group=this.textGroup(id,u.searchParams.get('group'),user),folder=u.searchParams.get('folder')||'';const draft=u.searchParams.get('draft')||'';if(draft&&(!uuid.test(draft)||folder))throw error('图片草稿无效');if(folder)this.folderTrail(id,group,folder);if((this.active.get(user.id)||0)>=2)throw error('已有文件正在上传，请稍后再试',429);const length=Number(req.headers['content-length']);if(req.headers['content-length']!==undefined&&(!Number.isSafeInteger(length)||length<0))throw error('文件长度无效',400);const name=safeName(u.searchParams.get('name')),location=this.uploadDirectory(id),fileID=randomUUID(),temporary=noLinks(location.folder,path.join(location.folder,'.upload-'+fileID+'.part')),destination=noLinks(location.folder,path.join(location.folder,fileID+'_'+name));let committed=false,size=0,claimed=0,first=Buffer.alloc(0);const hash=createHash('sha256');const expected=Number.isFinite(length)?length:0;
  const trustedProfile=profileName.test(name)&&!draft&&Number.isFinite(length)&&length<=600000&&(room.owner===user.id||room.role==='admin');
  if(this.storagePolicy(id).origin!=='host'&&!trustedProfile)throw error('本频道原件存放在发送者电脑，请更新客户端后重试',409);
  this.reserveUpload(id,expected);claimed=expected;
  this.active.set(user.id,(this.active.get(user.id)||0)+1);this.requests.add(req);req.setTimeout(60000,()=>req.destroy());
  try{
   const files=this,parallelIO=this.service.windowsServerIO;
   if(parallelIO)await checkUploadSpaceInPool(location.folder,expected);
   else checkUploadSpace(location.folder,expected);
   let nextSpaceCheck=8*1024*1024;
   const counter=new Transform({transform(chunk,_encoding,done){
    size+=chunk.length;
    if(!Number.isSafeInteger(size)){done(error('文件长度无法安全表示',413));return;}
    if(size>claimed)try{files.reserveUpload(id,size-claimed);claimed=size}catch(e){done(e);return;}
    hash.update(chunk);
    if(first.length<32)first=Buffer.concat([first,chunk.subarray(0,32-first.length)]);
    if(size>=nextSpaceCheck){
     nextSpaceCheck=size+8*1024*1024;
     if(parallelIO){checkUploadSpaceInPool(location.folder).then(()=>done(null,chunk),done);return;}
     try{checkUploadSpace(location.folder)}catch(e){done(e);return;}
    }
    done(null,chunk);
   }});
   const buffer=parallelIO?{highWaterMark:256*1024}:{};
   await pipeline(req,this.limitTransfer(id),counter,createWriteStream(temporary,{flags:'wx',...buffer}));
   const current=this.access(user,id,external,(req.p2pIngress?'p2p':req.socket.remoteAddress||''));
   if(current.status!=='active'||this.deleting.has(id))throw error('频道已停止，上传未保存',410);
   this.textGroup(id,group,user);
   if(folder)this.folderTrail(id,group,folder);
   req.checkPolicy?.();
   this.reserveUpload(id);
   if(this.storagePolicy(id).origin!=='host'&&!trustedProfile)throw error('频道文件保存方式已变更，请重新发送',409);
   if(location.id)this.uploadLocations.directory(id,location.id);
   const mime=imageType(first)||'application/octet-stream';
   if(draft&&!mime.startsWith('image/'))throw error('草稿只支持 PNG、JPG、GIF、WebP 和 BMP 图片',415);
   const created=Date.now(),relayUntil=!draft&&!profileName.test(name)&&this.channelRetention(id)==='local'?created+CHANNEL_RELAY_TIME:0;
   const file={id:fileID,room_id:id,group_id:group,user_id:user.id,name,mime,size,sha256:hash.digest('hex'),relative_path:location.id?'':path.relative(this.root,destination),location_id:location.id,created,expires:relayUntil||created+(draft?IMAGE_DRAFT_LIFETIME:FILE_LIFETIME),relay_until:relayUntil,permanent:0,deleted:0,folder_id:folder};
   this.storeAttachment(file,temporary,destination);
   const result=this.recordUpload(file,user,draft);
   committed=true;
   json(res,200,result);
  }catch(e){for(const file of (committed?[temporary]:[temporary,destination]))if(existsSync(file))try{unlinkSync(noLinks(location.folder,file))}catch{}throw e}finally{this.releaseUpload(id,claimed);this.requests.delete(req);this.active.set(user.id,Math.max(0,(this.active.get(user.id)||1)-1))}
 }
 sweep(now=Date.now()){
  if(this.service.maintenance?.loaded&&now-(this.lastHistorySweep||0)>=3600000){
   this.lastHistorySweep=now;
   void this.pruneChatHistory(now).catch(()=>{this.lastHistorySweep=0});
  }
  this.db.prepare('DELETE FROM events WHERE id IN (SELECT id FROM events WHERE relay_until>0 AND relay_until<=? LIMIT 2000)').run(now);
  for(const file of this.db.prepare('SELECT * FROM attachments WHERE permanent=0 AND deleted=0 AND expires<=? LIMIT 500').all(now)){try{const absolute=this.attachmentPath(file);if(absolute&&existsSync(absolute))unlinkSync(absolute);if(file.relay_until||file.draft_id)this.db.prepare('DELETE FROM attachments WHERE id=?').run(file.id);
    else this.db.prepare('UPDATE attachments SET deleted=1 WHERE id=?').run(file.id)
   }catch{}}
  this.db.prepare("DELETE FROM attachments WHERE deleted=1 AND (relay_until>0 OR draft_id<>'') AND expires<=?").run(now);
  const trash=path.join(this.root,'.trash');if(existsSync(trash))for(const name of readdirSync(trash)){if(!/^room-[a-f0-9-]+$/.test(name))continue;try{const staged=noLinks(this.root,path.join(trash,name)),row=this.db.prepare('SELECT c.folder FROM channel_storage c JOIN rooms r ON r.id=c.room_id WHERE c.room_id=?').get(name.slice(5));if(row){const original=noLinks(this.root,path.join(this.root,row.folder));if(!existsSync(original))renameSync(staged,original)}else rmSync(staged,{recursive:true,force:true})}catch{}}}
 stageDelete(id){
  if(this.deleting.has(id))throw error('频道正在删除',409);
  const row=this.db.prepare('SELECT folder FROM channel_storage WHERE room_id=?').get(id);
  const source=row?.folder?noLinks(this.root,path.join(this.root,row.folder)):null;
  let staged;
  if(source&&existsSync(source)){
   const trash=noLinks(this.root,path.join(this.root,'.trash'));
   mkdirSync(trash,{recursive:true});staged=noLinks(this.root,path.join(trash,'room-'+id));renameSync(source,staged);
  }
  this.deleting.add(id);
  return {id,source,staged};
 }
 finishDelete(id,stage){this.deleting.delete(id);this.pendingFlush.delete(id);this.archives.delete(id);if(stage?.staged)try{rmSync(noLinks(this.root,stage.staged),{recursive:true,force:true})}catch{}this.uploadLocations.collectDeleted(id)}
 restoreDelete(stage){if(!stage)return;this.deleting.delete(stage.id);if(stage.staged&&existsSync(stage.staged)&&!existsSync(stage.source))renameSync(noLinks(this.root,stage.staged),noLinks(this.root,stage.source));}
 async purgeRecalledBytes(){for(const row of this.db.prepare('SELECT id,room_id,location_id,name,relative_path,source_on_sender FROM attachments WHERE deleted=1 ORDER BY created DESC LIMIT 200').all())try{const file=this.attachmentPath(row);if(file&&existsSync(file))unlinkSync(file)}catch{}}
 async afterMessageRecall({message,files=[]}){for(const file of files){const row=this.db.prepare('SELECT * FROM attachments WHERE id=? AND deleted=1').get(file.id);if(row)try{const absolute=this.attachmentPath(row);if(absolute&&existsSync(absolute))unlinkSync(absolute)}catch{this.archiveError='消息已撤回，附件占用释放将在后续清理中重试'}}const rows=this.db.prepare("SELECT * FROM events WHERE room_id=? AND created=? AND ((type='message-update' AND json_extract(data,'$.id')=?)"+(files.length?" OR (type='file-update' AND json_extract(data,'$.id') IN ("+files.map(()=>'?').join(',')+"))":'')+") ORDER BY id").all(message.room,message.data.recalledAt,message.id,...files.map(file=>file.id));for(const row of rows)this.emit(message.room,{...row,data:JSON.parse(row.data)});await this.rewriteChat(message.room)}
 async afterHistoryClear({event}){this.emit(event.room_id,event);return this.rewriteChat(event.room_id)}
 async pruneChatHistory(now=Date.now()){
  if(this.historyPrune)return this.historyPrune;
  const job=(async()=>{
   const defaultDays=this.service.maintenance?.value.chatDays??15;
   for(const room of this.db.prepare('SELECT room_id,chat_days FROM channel_storage').all()){
    const days=room.chat_days??defaultDays;
    if(!days)continue;
    let removed=0,changes;
    do{
     changes=this.db.prepare("DELETE FROM events WHERE id IN (SELECT id FROM events WHERE room_id=? AND type IN ('message','message-update','file-update') AND created<? LIMIT 300)").run(room.room_id,now-days*86400000).changes;
     removed+=changes;
     await new Promise(resolve=>setImmediate(resolve));
    }while(changes&&!this.service.closed);
    if(removed)await this.rewriteChat(room.room_id);
    if(this.service.closed)break;
   }
   this.db.exec('PRAGMA incremental_vacuum(64)');
  })();
  this.historyPrune=job;this.tasks.add(job);
  try{await job}finally{this.tasks.delete(job);if(this.historyPrune===job)this.historyPrune=null}
 }
 async rewriteChat(roomId){const previous=this.rebuildQueue?.get(roomId)||Promise.resolve();this.rebuildQueue||=new Map();const task=previous.catch(()=>{}).then(()=>this.rebuildChat(roomId));this.rebuildQueue.set(roomId,task);this.tasks.add(task);try{await task;return true}catch{this.archiveError='聊天记录已更新，归档暂未刷新';return false}finally{this.tasks.delete(task);if(this.rebuildQueue.get(roomId)===task)this.rebuildQueue.delete(roomId)}}
 async rebuildChat(id){if(!this.db.prepare('SELECT 1 FROM rooms WHERE id=?').get(id))return;this.rebuilding||=new Set();this.rebuilding.add(id);const {chat}=this.ensure(id),file=chat+'.rewrite-'+randomUUID();let fd,cursor=0;try{fd=openSync(file,'w');while(true){const rows=this.db.prepare("SELECT e.id,e.room_id,e.group_id,e.user_id,u.name,e.type,e.data,e.created FROM events e JOIN users u ON u.id=e.user_id WHERE e.room_id=? AND e.type IN ('message','file-update','message-update') AND e.relay_until=0 AND e.id>? ORDER BY e.id LIMIT 400").all(id,cursor);if(!rows.length)break;writeSync(fd,rows.map(row=>JSON.stringify({...row,data:JSON.parse(row.data)})+'\n').join(''));cursor=rows.at(-1).id;await new Promise(resolve=>setImmediate(resolve))}closeSync(fd);fd=null;if(this.db.prepare('SELECT 1 FROM rooms WHERE id=?').get(id)){renameSync(file,chat);this.archives.set(id,cursor)}else if(existsSync(file))unlinkSync(file)}finally{if(fd!==null&&fd!==undefined)closeSync(fd);this.rebuilding.delete(id);if(existsSync(file))unlinkSync(file)}}
 async close(){
  this.closing=true;
  clearInterval(this.timer);
  await this.previews.close();clearTimeout(this.archiveTimer);
  for(const req of this.requests)req.destroy();
  await Promise.allSettled([...this.tasks]);await this.purgeRecalledBytes();
  for(const id of this.pendingFlush)try{this.flush(id)}catch{}
  this.pendingFlush.clear();
 }
}
export async function gatewayFiles(req,res,scope){
 const target=scope?scope.target:this.target;
 const upload=!scope&&req.method==='POST'&&req.url.startsWith('/api/files/upload?')?new URL(req.url,'http://localhost'):null;
 const room=upload?.searchParams.get('room')||'';
 const canStage=upload&&room&&!profileName.test(safeName(upload.searchParams.get('name')));
 const stash=(user,policy,register)=>{
  const length=Number(req.headers['content-length']);
  if(policy.usage.quota&&Number.isSafeInteger(length)&&length>policy.usage.remaining)throw error('群文件空间已满，请清理群文件后再试',507);
  return this.fileSources.save(req,{account:user.id,server:target?.fp||'local',room,maxBytes:policy.usage.quota?policy.usage.remaining:undefined},register,imageType,(file,mime)=>this.files.previews.image(file,mime,true));
 };
 if(!target){
  const cookie=scope?.cookie??this.jars.get('local')??'';
  if(canStage&&this.files.storagePolicy(room).origin!=='host'){
   const user=this.files.user(cookie);const channel=this.files.access(user,room);
   if(channel.status!=='active')throw error('频道已停止，不能分享文件',410);
   this.files.textGroup(room,upload.searchParams.get('group'),user);
   const policy=this.files.retentionStatus(room);
   const result=await stash(user,policy,async (body,file)=>{
    if(policy.origin==='archive')await this.channelArchives.stage(this.files.archivePlan(req,upload,user,body,false),file);
    return this.files.addSource(req,upload,user,body,false);
   });
   json(res,200,result);return;
  }
  await this.files.handle(req,res,cookie);return;
 }
 let preview;
 if(!scope){
  const user=await localUser(this);
  if(!user){json(res,401,{error:'请先登录'});return}
  preview=this.localChannelChat.preview(user.id,target.fp,req.url,req.method);
  let cached;try{cached=preview?.read()}catch{}
  if(cached){
   res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':cached.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   res.end(req.method==='HEAD'?undefined:cached);return;
  }
  await ensureRemote(this,user);
  if(this.target!==target)throw error('连接入口已改变，请重试',409);
  if(canStage){
   const cookie=this.jars.get(target.fp)||'';
   const mode=await this.remoteRequest(target,'/api/files/source-mode?'+new URLSearchParams({room}),{method:'GET',cookie});
   const policy=mode.status===200?JSON.parse(mode.body):null;
   if(policy&&['sender','archive'].includes(policy.origin)){
    const result=await stash(user,policy,async (body,file)=>{
     if(this.target!==target)throw error('连接入口已改变，请重试',409);
     if(policy.origin==='archive'){
      const plan=await this.remoteRequest(target,'/api/files/source-prepare?'+upload.searchParams,{method:'POST',cookie,body:Buffer.from(JSON.stringify(body))});
      const value=JSON.parse(plan.body);
      if(plan.status!==200)throw error(value.error||'独立存储暂不可用',plan.status);
      await this.channelArchives.stage(value,file);
      if(this.target!==target)throw error('连接入口已改变，请重试',409);
     }
     const response=await this.remoteRequest(target,'/api/files/source?'+upload.searchParams,{method:'POST',cookie,body:Buffer.from(JSON.stringify(body))});
     const value=JSON.parse(response.body);
     if(response.status!==200)throw error(value.error||'原件登记失败',response.status);
     return value;
    });
    json(res,200,result);return;
   }
   if(mode.status!==200&&mode.status!==404)throw error(JSON.parse(mode.body).error||'无法读取频道文件设置',mode.status);
  }
 }
 // The first manifest may wait for the verified media component installation.
 const timeout=req.url.endsWith('/preview/index.m3u8')?200000:60000;
 await new Promise((resolve,reject)=>{const headers={Cookie:scope?.cookie??this.jars.get(target.fp)??'',...(req.headers['content-type']?{'Content-Type':req.headers['content-type']}:{}),...(req.headers['content-length']?{'Content-Length':req.headers['content-length']}:{}),...(req.headers.range?{Range:req.headers.range}:{})};const upstream=https.request({hostname:target.address,port:target.port,path:req.url,method:req.method,headers,agent:target.agent,timeout},reply=>{
 if(reply.statusCode===307&&reply.headers.location&&reply.headers['x-tongpin-archive-fp']&&['GET','HEAD'].includes(req.method)){
  reply.resume();this.channelArchives.get(req,res,reply.headers.location,reply.headers['x-tongpin-archive-fp'],reply.headers['content-disposition']).then(resolve,reject);return;
 }
 const passed={};for(const name of ['content-type','content-length','content-disposition','cache-control','x-content-type-options','cross-origin-resource-policy','content-security-policy','accept-ranges','content-range'])if(reply.headers[name])passed[name]=reply.headers[name];res.writeHead(reply.statusCode,passed);
 const relayUntil=Number(reply.headers['x-tongpin-local-relay']);
 if(preview&&req.method==='GET'&&reply.statusCode===200&&relayUntil>Date.now()&&/^image\/jpeg\b/i.test(reply.headers['content-type']||'')){
  const chunks=[];let length=0;
  const capture=new Transform({transform(chunk,encoding,done){length+=chunk.length;if(length<=256*1024)chunks.push(chunk);done(null,chunk)}});
  pipeline(reply,capture,res).then(()=>{if(length<=256*1024)try{preview.save(relayUntil,Buffer.concat(chunks,length))}catch{};resolve()},reject);
 }else pipeline(reply,res).then(resolve,reject)});upstream.on('timeout',()=>upstream.destroy(error('文件传输超时，请重试',504)));upstream.on('error',reject);req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableFinished)upstream.destroy()});if(req.method==='GET'||req.method==='HEAD')upstream.end();else pipeline(req,upstream).catch(reject)});
}
