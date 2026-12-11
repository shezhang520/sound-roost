import {randomBytes,randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chatIdentity,sealMessage,openMessage,fileCrypt,fileToken,previewCrypt,previewLimits,previewMime,CHUNK} from './friend-chat-crypto.mjs';
import {videoFormat} from '../lib/attachment-kind.mjs';
import {encodePrivateVideoPreview} from './attachment-previews.mjs';
import {noLinks} from './storage-location.mjs';
const fail=(text,status=400)=>{throw Object.assign(Error(text),{status})};
export function chatUserID(key){const v=createHash('sha256').update(key).digest('hex').slice(0,32);return[v.slice(0,8),v.slice(8,12),v.slice(12,16),v.slice(16,20),v.slice(20)].join('-')}
function imageType(bytes){if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return'image/png';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return'image/jpeg';if(/^GIF8[79]a/.test(bytes.toString('ascii',0,6)))return'image/gif';if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return'image/webp';return'application/octet-stream'}
export class FriendChat{
 constructor(friends){this.f=friends;this.s=friends.s;this.uploads=new Map();this.decoded=new Map();this.cache=new Map();this.previewJob=null;this.timer=setInterval(()=>{for(const[id,u]of this.uploads)if(Date.now()-u.touched>600000)void this.cancel(id,u)},30000);this.timer.unref()}
 async context(peer){const {user}=await this.f.context();if(this.lastUser&&this.lastUser!==user.id){this.decoded.clear();this.cache.clear()}this.lastUser=user.id;const {identity,bundle}=chatIdentity(this.s.identities,user.id),state=await this.f.state();if(!state.configured)fail('请先连接主服务器并开通好友功能');if(state.error)fail('好友服务暂不可达，请刷新或重新配置');if(!state.chatVersion)fail('主服务器尚不支持好友聊天，请升级到1.1.0');const friend=state.contacts.find(v=>v.key===peer&&v.state==='accepted');if(!friend)fail('请先添加并确认好友',403);return{user,identity,bundle,friend,previews:state.chatPreviews,source:this.f.source}}
 async request(c,action,data){if(this.f.source!==c.source)fail('好友服务已更改，请重新打开聊天',409);const {user}=await this.f.context();if(user.id!==c.user.id)fail('账号已切换，请重新打开聊天',401);if(this.f.source!==c.source)fail('好友服务已更改，请重新打开聊天',409);return this.f.request(action,{peer:c.friend.key,...data},c.identity,c.source)}
 plain(c,row){if(row.recalled)return{text:'',attachments:[]};if(!row.packet||row.packet.sender!==row.sender||row.packet.receiver!==row.receiver||!((row.sender===c.identity.publicKey&&row.receiver===c.friend.key)||(row.receiver===c.identity.publicKey&&row.sender===c.friend.key)))throw Error('私聊消息身份校验失败');const key=c.identity.publicKey+':'+row.packet.signature;let v=this.decoded.get(key);if(!v){v=openMessage(c.identity,row.packet);if(typeof v.text!=='string'||v.text.length>2000||!Array.isArray(v.attachments)||v.attachments.length>1)throw Error('私聊内容格式无效');this.decoded.set(key,v);while(this.decoded.size>1000)this.decoded.delete(this.decoded.keys().next().value)}return v}
 hydrate(c,row){const own=row.sender===c.identity.publicKey,v=this.plain(c,row),files=v.attachments.map(meta=>{const state=row.files.find(f=>f.id===meta.id);if(!state||!Number.isSafeInteger(meta.size)||meta.size<0||typeof meta.name!=='string')throw Error('附件校验失败');const available=!state.removed&&!!state.complete&&(state.permanent||state.expires>Date.now()),id=chatUserID(row.sender),token=fileToken(this.s.gatewayToken,c.user.id,c.friend.key,meta.id);return{id:meta.id,room_id:'friend:'+c.friend.key,user_id:id,name:meta.name,mime:meta.mime,size:meta.size,created:row.created,expires:state.expires,permanent:!!state.permanent,available,image:['image/png','image/jpeg','image/gif','image/webp'].includes(meta.mime),video:!meta.mime?.startsWith('image/')&&!!videoFormat(meta.name),url:'/desktop/friends/file?'+new URLSearchParams({peer:c.friend.key,id:meta.id,t:token}),canManage:own,canRecall:own&&Date.now()-row.created<180000,recallUntil:row.created+180000,removedReason:state.removed}});return{id:row.id,name:own?c.user.name:c.friend.name,avatar:own?c.user.avatar:undefined,user_id:chatUserID(row.sender),created:row.created,data:{text:v.text,attachments:files,recalled:!!row.recalled}}}
 safeHydrate(c,row){try{return this.hydrate(c,row)}catch{return{id:row.id,name:row.sender===c.identity.publicKey?c.user.name:c.friend.name,user_id:chatUserID(row.sender),created:row.created,data:{text:'',attachments:[],verificationError:true}}}}
 async action({operation='list',peer,...data}={}){const c=await this.context(peer),key=c.user.id+':'+c.source.fp+':'+peer;
  if(operation==='list'||operation==='files'){const cached=this.cache.get(key),value=await this.request(c,operation==='files'?'chat-files-list':'chat-list',{before:data.before,watch:data.watch,...(!data.before&&!data.q&&operation==='list'&&cached?{etag:cached.etag}:{})});let rows=value.unchanged?cached.rows:value.messages;if(!rows)rows=[];if(!data.before&&operation==='list')this.cache.set(key,{etag:value.etag,rows,hasMore:value.unchanged?cached.hasMore:!!value.hasMore});let messages=rows.map(row=>this.safeHydrate(c,row));const q=String(data.q||'').trim().slice(0,200).toLowerCase();if(q)messages=messages.filter(m=>m.data.text.toLowerCase().includes(q)||m.data.attachments.some(f=>f.name.toLowerCase().includes(q)));return{messages,updates:(value.updates||[]).map(row=>this.safeHydrate(c,row)),selfName:c.user.name,hasMore:value.unchanged?cached.hasMore:!!value.hasMore,before:rows[0]?.id||data.before||0,now:value.now,self:chatUserID(c.identity.publicKey),peer:chatUserID(peer),encrypted:true}}
  if(operation==='send'){const text=String(data.text||'').trim();if(!text||text.length>2000)fail('消息需1–2000字');const packet=sealMessage(this.s.identities,c.identity,peer,c.friend.chatKey,{text,attachments:[]}),value=await this.request(c,'chat-send',{packet});this.cache.delete(key);return{message:this.hydrate(c,value.message),now:value.now}}
  if(operation==='recall'){const value=await this.request(c,'chat-recall',{id:data.id});this.cache.delete(key);return{message:this.hydrate(c,value.message)}}
  if(operation==='read'||operation==='clear'){const value=await this.request(c,'chat-'+operation,{through:data.through,confirmed:data.confirmed});if(operation==='clear')this.cache.delete(key);this.f.cache=null;return value}
  if(operation==='retention'||operation==='delete'){await this.request(c,operation==='delete'?'chat-file-remove':'chat-file-retention',{id:data.id,permanent:data.permanent});this.cache.delete(key);return{ok:true}}
  if(operation==='fileStart'){if(this.uploads.size>=2)fail('请先完成当前文件上传');const name=String(data.name||'').replace(/[\x00-\x1f\\/]/g,'_').slice(0,240);if(!name||!Number.isSafeInteger(data.size)||data.size<0)fail('文件信息无效');const id=randomUUID(),u={...c,id,name,size:data.size,key:randomBytes(32).toString('base64url'),prefix:randomBytes(8).toString('base64url'),hash:createHash('sha256'),index:0,mime:'application/octet-stream',touched:Date.now()};await this.request(c,'chat-file-start',{id,size:u.size});this.uploads.set(id,u);return{id,chunkSize:CHUNK,previews:c.previews}}
  if(operation==='fileCancel'){const u=this.uploads.get(data.id);if(u&&u.user.id===c.user.id&&u.friend.key===peer)await this.cancel(data.id,u);return{ok:true}}
  if(operation==='fileChunk'||operation==='fileFinish'){const u=this.uploads.get(data.id);if(!u||u.user.id!==c.user.id||u.friend.key!==peer||u.source!==c.source)fail('上传已取消或账号已切换',409);if(u.busy)fail('正在传送上一分块',409);u.busy=true;u.touched=Date.now();try{
    if(operation==='fileChunk'){if(data.index!==u.index||typeof data.bytes!=='string'||data.bytes.length>350000)fail('文件分块无效');const bytes=Buffer.from(data.bytes,'base64');if(bytes.length!==Math.min(CHUNK,u.size-u.index*CHUNK)||!bytes.length)fail('文件分块长度不符');if(u.index===0)u.mime=imageType(bytes);const cipher=fileCrypt(u.key,u.prefix,u.id,u.index,bytes);await this.request(c,'chat-file-chunk',{id:u.id,index:u.index,bytes:cipher.toString('base64')});if(c.previews&&videoFormat(u.name)&&u.mime==='application/octet-stream'&&u.size<=768*1024*1024&&!u.noPreview){
     try{await this.stageVideo(u,bytes);}
     catch{u.noPreview=true;await this.clearStage(u);}
    }
    u.hash.update(bytes);u.index++;return{sent:Math.min(u.size,u.index*CHUNK)}}if(u.index!==Math.ceil(u.size/CHUNK))fail('文件尚未传完');await this.request(c,'chat-file-finish',{id:u.id});if(!u.packet){
    if(c.previews&&u.mime.startsWith('image/'))await this.sendImagePreviews(c,u,data.previews);const meta={id:u.id,name:u.name,size:u.size,mime:u.mime,key:u.key,prefix:u.prefix,sha256:u.hash.digest('hex')};u.packet=sealMessage(this.s.identities,c.identity,peer,c.friend.chatKey,{text:'',attachments:[meta]},[u.id])}const packet=u.packet;const value=await this.request(c,'chat-send',{packet});this.uploads.delete(u.id);this.cache.delete(key);
    if(u.stage&&!this.previewJob)this.scheduleVideoPreview(c,u);
    else if(u.stage)await this.clearStage(u);
    return{message:this.hydrate(c,value.message),now:value.now}}finally{u.busy=false}}
  fail('未知好友聊天操作');
 }
 async stageVideo(up,bytes){
  if(!up.stage){
   const root=noLinks(this.s.dataDir,path.join(this.s.dataDir,'attachment-previews'));
   await fs.mkdir(root,{recursive:true});
   up.stage={root,input:noLinks(root,path.join(root,'friend-'+up.id+'.input.part')),output:noLinks(root,path.join(root,'friend-'+up.id+'.video.part'))};
  }
  await fs.writeFile(up.stage.input,bytes,{flag:up.index?'a':'wx',mode:0o600});
 }
 async clearStage(up){
  const files=up.stage;up.stage=null;
  if(files)await Promise.allSettled([files.input,files.output].map(async file=>fs.unlink(noLinks(files.root,file))));
 }
 async sendPreview(c,up,kind,size,read,signal){
  signal?.throwIfAborted();
  const id=up.id;
  await this.request(c,'chat-preview-start',{id,kind,size});
  for(let offset=0,index=0;offset<size;offset+=CHUNK,index++){
   signal?.throwIfAborted();
   const length=Math.min(CHUNK,size-offset),bytes=await read(offset,length);
   if(bytes.length!==length)throw Error('附件预览不完整');
   await this.request(c,'chat-preview-chunk',{id,kind,index,bytes:previewCrypt(up.key,id,kind,index,bytes).toString('base64')});
  }
  signal?.throwIfAborted();
  await this.request(c,'chat-preview-finish',{id,kind});
 }
 async sendImagePreviews(c,up,previews){
  for(const kind of ['thumb','image']){
   const encoded=previews?.[kind];
   if(typeof encoded!=='string'||encoded.length>Math.ceil(previewLimits[kind]/3)*4)continue;
   const bytes=Buffer.from(encoded,'base64');
   if(bytes.length>previewLimits[kind]||imageType(bytes)!=='image/jpeg')continue;
   await this.sendPreview(c,up,kind,bytes.length,(offset,length)=>bytes.subarray(offset,offset+length)).catch(()=>{});
  }
 }
 scheduleVideoPreview(c,up){
  const stage=up.stage,control=new AbortController();
  this.previewAbort=control;
  this.previewJob=(async()=>{
   const binary=await this.s.mediaTools?.get();
   if(!binary||control.signal.aborted)return;
   const size=await encodePrivateVideoPreview(binary,stage.input,videoFormat(up.name),stage.output,previewLimits.video,control.signal);
   const handle=await fs.open(stage.output,'r');
   try{
    await this.sendPreview(c,up,'video',size,async(offset,length)=>{
     const {buffer,bytesRead}=await handle.read({buffer:Buffer.alloc(length),position:offset});
     return buffer.subarray(0,bytesRead);
    },control.signal);
   }finally{await handle.close();}
  })().catch(()=>{}).finally(async()=>{
   await this.clearStage(up);this.previewJob=null;this.previewAbort=null;
  });
 }
 async cancel(id,u){this.uploads.delete(id);await this.clearStage(u);await this.request(u,'chat-file-remove',{id}).catch(()=>{})}
 async openAttachment(url){
  const peer=url.searchParams.get('peer'),id=url.searchParams.get('id');
  if(!/^[a-f0-9-]{36}$/.test(id||''))fail('附件编号无效',400);
  const c=await this.context(peer),expected=fileToken(this.s.gatewayToken,c.user.id,peer,id),actual=String(url.searchParams.get('t')||'');
  if(actual.length!==expected.length||!timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))fail('附件访问已失效，请重新打开聊天',403);
  const result=await this.request(c,'chat-file-message',{id}),v=this.plain(c,result.message),meta=v.attachments.find(f=>f.id===id);
  if(!meta)fail('附件身份不符',403);
  const file=this.hydrate(c,result.message).data.attachments.find(f=>f.id===id);
  if(!file.available)fail('文件已过期或不可用',410);
  return {id,c,meta,file};
 }
 async preview(req,res,url){
  const kind=url.searchParams.get('kind');
  if(!Object.hasOwn(previewLimits,kind))fail('此附件没有预览',404);
  const {c,meta,id,file}=await this.openAttachment(url);
  if(!c.previews||kind==='video'&&!file.video||kind!=='video'&&!file.image)fail('此附件没有预览',404);
  let info;
  try{info=await this.request(c,'chat-preview-info',{id,kind});}
  catch{fail('附件预览尚未准备好',404);}
  const size=info.size;
  if(!Number.isSafeInteger(size)||size<=0||size>previewLimits[kind])fail('附件预览大小无效',502);
  const range=req.headers.range&&/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  let start=0,end=size-1;
  if(range){
   if(range[1]){start=Number(range[1]);if(range[2])end=Math.min(end,Number(range[2]));}
   else if(range[2])start=Math.max(0,size-Number(range[2]));
  }
  if(req.headers.range&&(!range||!range[1]&&!range[2]||!Number.isSafeInteger(start)||start>end)){
   res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return;
  }
  res.writeHead(range?206:200,{'Content-Type':previewMime(kind),'Content-Length':end-start+1,'Accept-Ranges':'bytes',
   ...(range?{'Content-Range':`bytes ${start}-${end}/${size}`}:{}),'Cache-Control':'no-store',
   'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
  for(let index=Math.floor(start/CHUNK);index*CHUNK<=end&&req.method!=='HEAD';index++){
   if(res.destroyed)return;
   const value=await this.request(c,'chat-preview-get',{id,kind,index});
   const plain=previewCrypt(meta.key,id,kind,index,Buffer.from(value.bytes,'base64'),true);
   if(plain.length!==Math.min(CHUNK,size-index*CHUNK)||index===0&&kind!=='video'&&imageType(plain)!=='image/jpeg')throw Error('附件预览校验失败');
   const offset=index*CHUNK,chunk=plain.subarray(Math.max(0,start-offset),end-offset+1);
   if(res.destroyed)return;
   if(!res.write(chunk))await new Promise(resolve=>{
    const done=()=>{res.off('drain',done);res.off('close',done);resolve();};
    res.once('drain',done);res.once('close',done);
   });
  }
  res.end();
 }
 async download(req,res,url){const {id,c,meta,file}=await this.openAttachment(url);const image=file.image&&url.searchParams.get('preview')==='1';res.writeHead(200,{'Content-Type':image?file.mime:'application/octet-stream','Content-Length':file.size,'Content-Disposition':(image?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(file.name),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"});let closed=false;res.once('close',()=>closed=true);const hash=createHash('sha256');for(let index=0;index<Math.ceil(meta.size/CHUNK);index++){if(closed)return;const block=await this.request(c,'chat-file-get',{id,index}),plain=fileCrypt(meta.key,meta.prefix,id,index,Buffer.from(block.bytes,'base64'),true);if(index===0&&image&&imageType(plain)!==meta.mime)throw Error('图片格式不符');hash.update(plain);if(!res.write(plain))await new Promise(resolve=>{const done=()=>{res.off('drain',done);res.off('close',done);resolve()};res.once('drain',done);res.once('close',done)});}if(hash.digest('hex')!==meta.sha256)throw Error('附件完整性校验失败');res.end()}
 reset(){this.previewAbort?.abort();this.decoded.clear();this.cache.clear();for(const[id,u]of this.uploads)void this.cancel(id,u)}
 async close(){clearInterval(this.timer);this.previewAbort?.abort();await Promise.allSettled([this.previewJob,...[...this.uploads].map(([id,u])=>this.cancel(id,u))]);this.decoded.clear();this.cache.clear()}
}
