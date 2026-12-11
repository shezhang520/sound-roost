import {MainProfiles} from './main-profiles.mjs';
import {MainService} from './main-service.mjs';
import {ServerChannels} from './server-channels.mjs';
import {ServerPermissions} from './server-permissions.mjs';
import {ServerAccess} from './server-access.mjs';
import {ServerAccounts} from './server-accounts.mjs';
import {ServerRobots} from './server-robots.mjs';
import {roomCapacity} from '../lib/room-capacity.mjs';
import {PluginReleaseStore} from './plugin-releases.mjs';
import {ReleaseStore} from './updates.mjs';
import {ServerListeners} from './server-listeners.mjs';
import {networkInterfaces} from 'node:os';
import {DesktopService} from './service.mjs';
import {randomBytes,createHash} from 'node:crypto';import {readFileSync,writeFileSync} from 'node:fs';import path from 'node:path';
export class DedicatedServer{
 constructor(options){
  this.home=options.serverHome;const s=this.service=new DesktopService({...options,windowsServerIO:process.platform==='win32'});s.dedicated=true;s.releases=new ReleaseStore(options.root,options.dataDir);s.pluginReleases=new PluginReleaseStore(s);this.startupError='';this.listeners=new ServerListeners(s);this.main=new MainService(s,this.listeners);this.profiles=new MainProfiles(this.main);s.mainService=this.main;this.channels=new ServerChannels(this);s.channelListeners=this.channels;this.access=new ServerAccess(this);this.permissions=new ServerPermissions(this);this.bots=new ServerRobots(this);this.autoMain=options.main??options.port!==0;
  this.manualStart=options.manualStart===true;
  this.activationPending=this.manualStart;
  this.channelsEnabled=true;
  if(this.home)s.storageConfigure=d=>this.home.configure(d);s.publicEntry=()=>this.channels.currentEntry();s.getInvite=(code,scope,address)=>this.channels.invite(code,scope,address);s.startHost=()=>this.channels.startAll();s.stopHost=()=>this.channels.close();s.changePorts=d=>this.configure(d);
  const validate=this.main.validate.bind(this.main);this.main.validate=value=>{const next=validate(value);this.channels.validateMain(next);return next};
  const methods={serverPluginReleases:()=>{this.session();return {releases:s.pluginReleases.list()}},serverPluginPublish:d=>{this.session();if(!this.main.directory)throw Error('请先启动主服务器，再发布插件');return s.pluginReleases.publish(this.ownerID,d)},serverMainProfiles:d=>this.profiles.list(d),serverMainProfile:d=>this.profiles.detail(d),serverMainRemoveProfile:d=>this.profiles.remove(d),serverMainRestoreProfile:d=>this.profiles.restore(d),serverAnnouncement:d=>this.announcement(d),serverRoomGroups:d=>this.channelWorkspace('groups',d),serverRoomMembers:d=>this.channelWorkspace('members',d),serverChannelTasks:d=>this.channelWorkspace('tasks',d),serverPermissions:d=>this.permissions.list(d.room),serverPermissionsSave:d=>this.permissions.save(d),serverHomeInfo:()=>this.home?.info()||{root:s.dataDir,portable:false},serverHomeConfigure:d=>{if(!this.home)throw Error('请从 Windows 服务端修改 Mainserver 保存位置');return this.home.configure(d)},serverHomeImport:d=>this.home.importProfile(d),serverHomeOpen:()=>this.openHome(),serverMainMonitor:()=>this.monitor(),serverMainStatus:()=>this.main.info(),serverMainConfigure:d=>this.channels.exclusive(()=>this.main.configure(d,{listen:!this.activationPending})),serverMainDiagnose:()=>this.mainDiagnose(),serverStatus:()=>this.status(),serverStart:settings=>this.manualStart?this.activate(settings):this.startListening(),serverRelease:()=>s.releases.info(),serverUpdateInvite:()=>this.updateInvite(),serverConfigure:d=>this.configure(d),serverCreate:d=>this.createRoom(d),serverInvite:(id,scope,address)=>this.invite(id,scope,address),serverKick:d=>this.kick(d),serverModerate:d=>this.moderate(d),serverRole:d=>this.role(d),serverManage:d=>this.manage(d),serverChannelConfigure:d=>this.channels.configure(d.id,d),serverChannelRetention:d=>this.channelWorkspace('storage',d),serverArchiveCode:d=>this.archiveCode(d),serverChannelDiagnose:d=>this.channels.diagnose(d.id),serverBan:d=>this.access.ban(d),serverUnban:d=>this.access.unban(d),serverBans:()=>({bans:this.access.list()}),serverUsers:d=>({users:this.access.users(d)}),serverAudit:()=>({events:s.db.prepare('SELECT * FROM server_audit ORDER BY id DESC LIMIT 100').all()}),serverRobotState:()=>({bindings:this.bots.list()}),serverRobotRetry:d=>this.bots.attach(d)};
  s.serverMethods=Object.keys(methods);Object.assign(s,methods);
  this.accounts=new ServerAccounts(this);
  const accountMethods={serverAccounts:d=>this.accounts.list(d),serverAccount:d=>this.accounts.detail(d),serverAccountDelete:d=>this.accounts.remove(d)};
  s.serverMethods.push(...Object.keys(accountMethods));Object.assign(s,accountMethods);
 }
 async start(){
  await this.owner();
  const origin=await this.service.startGateway();
  if(!this.activationPending){
   await this.startListening();
   if(this.autoMain)await this.main.start();
   this.bots.start();
  }
  this.sessionTimer=setInterval(()=>{try{this.session()}catch{}},3600000);
  this.sessionTimer.unref();
  return origin;
 }
 async startListening(){await this.channels.startAll();this.startupError=[...this.channels.errors.values()].join('；');return this.status()}
 activate(settings,progress=()=>{},channelsEnabled=this.channelsEnabled){
  return this.channels.exclusive(async()=>{
   if(this.service.closed||this.channels.closed)throw Error('服务端正在关闭');
   if(settings!=null)await this.main.configure(settings,{listen:!this.activationPending});
   const first=this.activationPending;
   this.activationPending=false;
   this.channelsEnabled=channelsEnabled;
   if(this.autoMain&&this.main.settings.enabled){
    progress('正在启动主服务 TCP '+this.main.settings.port+'…');
    await this.main.start();
   }
   if(this.channelsEnabled){
    progress('正在启动频道 TCP / UDP…');
    await this.channels.restore();
   }else{
    for(const id of this.channels.listeners.keys())await this.channels.stop(id);
    this.channels.errors.clear();
    if(!first)void this.bots.tick();
   }
   if(first&&!this.service.closed)this.bots.start();
   return this.status();
  });
 }
 async updateInvite(){await this.service.identity();if(!this.main.directory)throw Error('请先启用主服务，再生成好友与客户端更新入口');const value=this.main.info();return{invite:value.updateInvite,address:value.endpoint}}
 async owner(){
  const s=this.service,file=path.join(s.dataDir,'server-owner.json');let stored;
  try{stored=JSON.parse(readFileSync(file,'utf8'))}catch{}
  if(stored&&s.db.prepare('SELECT id FROM users WHERE id=?').get(stored.id))this.ownerID=stored.id;
  else{
   const result=await s.core('POST','/api/auth/register',JSON.stringify({name:'服务器管理员',email:randomBytes(12).toString('hex')+'@tongpin.invalid',password:randomBytes(32).toString('hex')}),'');const data=await result.json();if(!result.ok)throw Error(data.error);
   this.ownerID=data.user.id;writeFileSync(file,JSON.stringify({id:this.ownerID}));
  }
  this.adminToken=randomBytes(32).toString('hex');this.session();
 }
 session(){
  const s=this.service,token=createHash('sha256').update(this.adminToken).digest('hex');s.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?) ON CONFLICT(token) DO UPDATE SET expires=excluded.expires').run(token,this.ownerID,Date.now()+1209600000);s.jars.set('local','tp_session='+this.adminToken);
 }
 status(){const s=this.service,now=Date.now(),members=s.db.prepare("SELECT p.*,u.name,r.name room_name,CASE WHEN p.user_id=r.owner THEN 'owner' ELSE m.role END role,m.media_locks FROM peers p JOIN users u ON u.id=p.user_id JOIN rooms r ON r.id=p.room_id JOIN members m ON m.room_id=r.id AND m.user_id=p.user_id WHERE p.seen>? ORDER BY r.name,u.name").all(now-65000);return{...s.info(),storageDisk:s.files.dataDisk(),mainService:this.main.info(),startupError:this.manualStart?[this.main.error,...this.channels.errors.values()].filter(Boolean).join('；'):this.startupError,...(this.manualStart?{activationPending:this.activationPending,channelsEnabled:this.channelsEnabled}:{}),channelsRunning:this.channels.listeners.size,suggestedPort:this.channels.suggested(),online:members.length,members,interfaces:Object.entries(networkInterfaces()).flatMap(([name,rows])=>rows.filter(row=>row.family==='IPv4'&&!row.internal).map(row=>({name,address:row.address}))),rooms:s.db.prepare('SELECT r.*,u.name owner_name FROM rooms r JOIN users u ON u.id=r.owner ORDER BY r.created DESC').all().map(r=>this.channels.describe(r)),robotBindings:this.bots.list()}}
 async archiveCode({room}={}){
  this.session();
  const mapping=this.channels.configuration(room);
  if(!mapping||!this.channels.listeners.has(room))throw Error('请先启动文件存储频道');
  await this.service.identity();
  const address=mapping.address||this.service.localAddresses()[0];
  return this.service.channelArchives.code(room,address,mapping.address?mapping.externalPort:mapping.port,this.service.fp);
 }
 async announcement(data={}){this.session();const room=String(data.room||''),get=!Object.hasOwn(data,'content')&&!data.action,r=await this.service.core(get?'GET':'POST',get?'/api/room/announcement?'+new URLSearchParams({...data,room}):'/api/room/announcement',get?null:JSON.stringify({...data,room}),this.service.cookie()),v=await r.json();if(!r.ok)throw Object.assign(Error(v.error),{status:r.status});return v}
 async mainDiagnose(){const {probeEndpoint}=await import('./network.mjs'),{pinnedAgent}=await import('./service.mjs');await this.service.identity();const m=this.main.info(),checks=[];for(const target of[{name:'主服务本机监听',address:'127.0.0.1',port:m.port,fp:this.service.fp},...(m.address?[{name:'主服务映射入口',address:m.address,port:m.externalPort,fp:this.service.fp}]:[])])checks.push({name:target.name,...await probeEndpoint(target,pinnedAgent)});return{checks,ok:checks.every(c=>c.ok),message:'主服务只处理好友与更新。每个频道需要自己的 TCP 映射；检测由服务器发起，外部入口还需朋友验证。'}}
 async channelWorkspace(route,data={}){
  this.session();
  const write=!!data.action||route==='remove-member'||route==='storage'&&['mode','chatDays','fileQuotaBytes','fileUploadKBps','archiveCode','fileOrigin','fileLocalPath'].some(key=>data[key]!==undefined);
  const response=await this.service.core(write?'POST':'GET','/api/room/'+route+(write?'':'?'+new URLSearchParams(data)),write?JSON.stringify(data):null,this.service.cookie());
  const value=await response.json();if(!response.ok)throw Object.assign(Error(value.error),{status:response.status});
  if(write&&data.action!=='access-list')this.access.audit(route,data.room,data.user||null,String(data.action||'remove'));
  return value;
 }
 async kick({peer,user,room}={}){
  const s=this.service,member=peer?s.db.prepare('SELECT * FROM peers WHERE id=?').get(String(peer)):null;
  if(peer&&!member)throw Error('该成员已经离线');
  if(member){
   const bot=s.db.prepare('SELECT * FROM room_robots WHERE peer_id=?').get(peer);
   if(bot){await this.bots.disable(bot.room_id,bot.robot_id);return this.status()}
   user=member.user_id;room=member.room_id;
  }
  await this.channelWorkspace('remove-member',{room,user});return this.status();
 }
 async moderate(data={}){this.session();const r=await this.service.core('POST','/api/room/moderate',JSON.stringify(data),this.service.cookie());const value=await r.json();if(!r.ok)throw Object.assign(Error(value.error),{status:r.status});this.access.audit('media-policy',data.room,data.target,data.kind+':'+data.locked);this.service.broadcastPresence();return value}
 async role({peer,role}={}){const s=this.service;if(!['admin','member'].includes(role))throw Error('身份无效');const member=s.db.prepare('SELECT p.*,m.role FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id WHERE p.id=?').get(String(peer));if(!member)throw Error('成员已离线');if(member.user_id===this.ownerID||member.role==='robot')throw Error('不能修改房主或机器人的身份');s.db.prepare('UPDATE members SET role=? WHERE room_id=? AND user_id=?').run(role,member.room_id,member.user_id);s.db.prepare('DELETE FROM server_member_permissions WHERE room_id=? AND user_id=?').run(member.room_id,member.user_id);s.pruneRestrictedVoice(member.room_id);s.broadcastPresence();this.access.audit('role',member.room_id,member.user_id,role);return this.status()}
 async configure(data={}){return this.channels.exclusive(async()=>{const s=this.service,value=this.channels.validate({port:data.port??s.port,externalPort:data.externalPort??s.settings.externalPort,address:data.address??s.settings.address},'defaults');s.saveNetworkSettings({...s.settings,...value});s.settings={...s.settings,...value};s.port=value.port;return this.status()})}
 async createRoom(data={}){return this.channels.exclusive(async()=>{const s=this.service;this.session();const selected=data.port??this.channels.suggested(),config=this.channels.validate({port:selected,externalPort:data.externalPort??selected,address:data.address??s.settings.address??'',udpPort:data.udpPort,externalUDPPort:data.externalUDPPort},'new');const response=await s.core('POST','/api/rooms',JSON.stringify({name:data.name,topic:data.topic,max_members:data.max_members??0,fileQuotaBytes:data.fileQuotaBytes,fileUploadKBps:data.fileUploadKBps,fileLocalPath:data.fileLocalPath,network_mode:'portmap'}),s.cookie());const value=await response.json();if(!response.ok)throw Error(value.error);try{await this.channels.apply(value.room.id,config)}catch(e){await s.core('POST','/api/room/delete',JSON.stringify({room:value.room.id}),s.cookie());s.db.prepare('DELETE FROM server_channel_ports WHERE room_id=?').run(value.room.id);throw e}this.access.audit('channel-create',value.room.id,null,String(config.port));return{room:this.channels.describe(value.room),...(this.activationPending||!this.channelsEnabled?{}:await this.invite(value.room.id,config.address?'public':'lan'))}})}
 async invite(id,scope='public',address){const r=this.service.db.prepare('SELECT * FROM rooms WHERE id=?').get(String(id));if(!r)throw Error('频道不存在');return this.channels.invite(r.code,scope,address)}
 async openHome(){const {execFile}=await import('node:child_process');await new Promise((r,j)=>execFile('explorer.exe',[this.service.dataDir],{windowsHide:true},e=>e&&e.code!==1?j(e):r()));return{ok:true}}
 monitor(){const dir=this.main.directory;if(!dir)return{running:false,profiles:[],rooms:[]};const now=Date.now(),rows=dir.db.prepare('SELECT key,name,seen,presence FROM profiles ORDER BY seen DESC LIMIT 300').all().map(v=>({...v,online:v.seen>now-75000,presence:v.presence?JSON.parse(v.presence):null}));return{running:true,profiles:rows.map(v=>({key:v.key,name:v.name,online:v.online,seen:v.seen,room:v.online?v.presence?.name:null})),rooms:rows.filter(v=>v.online&&v.presence).map(v=>({key:v.key,owner:v.name,name:v.presence.name,seen:v.seen,p2p:v.presence.mode==='p2p'||/^TP2-/.test(v.presence.invite)||/^TP3-/.test(v.presence.invite)&&Buffer.from(v.presence.invite.slice(4),'base64url')[1]===1}))}}
 async manage(data){return this.channels.exclusive(()=>this.manageRoom(data))}
 async manageRoom({id,action,name,topic,max_members}={}){
  const s=this.service,room=s.db.prepare('SELECT * FROM rooms WHERE id=?').get(String(id));if(!room)throw Error('频道不存在');if(!['pause','resume','delete','edit'].includes(action))throw Error('未知操作');
  if(action==='edit'){const capacity=max_members===undefined?null:roomCapacity(max_members);name=String(name||'').trim();topic=String(topic||'').trim();if(!name||name.length>40||topic.length>100)throw Error('名称需 1–40 字，简介最多 100 字');const row=s.db.prepare('UPDATE rooms SET name=?,topic=?,max_members=COALESCE(?,max_members),info_revision=info_revision+1 WHERE id=? RETURNING info_revision,max_members').get(name,topic,capacity,room.id),data=JSON.stringify({id:room.id,name,topic,max_members:row.max_members,info_revision:row.info_revision}),created=Date.now();const inserted=s.db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created) VALUES(?,?,?,'room-update',?,?)").run(room.id,this.ownerID,'',data,created);const event={id:Number(inserted.lastInsertRowid),room_id:room.id,user_id:this.ownerID,peer_id:'',type:'room-update',data:JSON.parse(data),created};for(const ws of s.clients)if(ws.peer.room_id===room.id&&ws.readyState===1)ws.send(JSON.stringify({type:'event',event}));s.broadcastPresence();this.access.audit('channel-edit',id,null);return this.status()}
  if(action==='resume'){s.db.prepare("UPDATE rooms SET status='active' WHERE id=?").run(id);await this.channels.restore();if(this.channels.errors.has(id))throw Error(this.channels.errors.get(id));void this.bots.tick();return this.status()}
  this.bots.stopRoom(id);await this.channels.stop(id);
  if(action==='delete'){this.bots.forgetRoom(id);const response=await s.core('POST','/api/room/delete',JSON.stringify({room:id}),s.cookie());if(!response.ok)throw Error((await response.json()).error);s.db.prepare('DELETE FROM server_channel_ports WHERE room_id=?').run(id);s.db.prepare('DELETE FROM server_bans WHERE scope=?').run('room:'+id);s.db.prepare('DELETE FROM server_member_permissions WHERE room_id=?').run(id)}else{s.db.prepare("UPDATE rooms SET status='paused' WHERE id=?").run(id);s.db.prepare('DELETE FROM peers WHERE room_id=?').run(id)}
  s.broadcastPresence();this.access.audit('channel-'+action,id,null);return this.status();
 }
 async close(){
  if(this.service.closed)return;
  clearInterval(this.sessionTimer);
  this.bots.close();
  if(this.manualStart){
   this.channels.closed=true;
   await this.channels.queue.catch(()=>{});
  }
  try{await this.service.close()}finally{await this.home?.close()}
 }
}
