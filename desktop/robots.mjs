import {ServiceConsoles} from './service-console.mjs';
import{rm as removeTree}from'node:fs/promises';
import{RobotDiagnostics}from'./robot-diagnostics.mjs';import{RobotFiles}from'./robot-files.mjs';
import{RobotPolicy}from'./robot-policy.mjs';
import {inspectPlugin} from './plugin-inspection.mjs';
import {RobotPrivateSettings} from './robot-private-settings.mjs';
import{PluginConnectorHost}from'./plugin-connector-host.mjs';import{PluginPanelBroker}from'./plugin-panel.mjs';
import {MusicFocus,musicTag} from '../lib/music-focus.mjs';
import {canAccessScope,channelScope} from './channel-scope.mjs';
import {pluginAcceptsMessage} from './robot-plugin-format.mjs';
import {PluginHost,readPluginFolder} from './robot-plugin-host.mjs';
import {noLinks} from './storage-location.mjs';
import {installPluginFolder} from './robot-folder-install.mjs';
import {RobotVideo} from './robot-video.mjs';
import {robotPackage,parseRobotCommand} from './robot-format.mjs';import {robotFetch} from './robot-net.mjs';import {randomUUID,randomBytes,createHash} from 'node:crypto';import {readFileSync,writeFileSync,mkdirSync,unlinkSync,existsSync,rmSync} from 'node:fs';import {spawn} from 'node:child_process';import path from 'node:path';import {pipeline} from 'node:stream/promises';import {localUser,ensureRemote} from './accounts.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex'),fail=(message,status=400)=>Object.assign(Error(message),{status});
const canPlayAudio=plugin=>plugin.format!=='tongpin-plugin-v2'||plugin.permissions.audio===true;
export class Robots{
 constructor(s){this.s=s;this.removing=new Set();this.policy=new RobotPolicy(this);this.diagnostics=new RobotDiagnostics(this);this.attachments=new RobotFiles(this);this.privateSettings=new RobotPrivateSettings(this);this.musicCenter=new PluginConnectorHost(this);this.panels=new PluginPanelBroker(this);this.consoles=new ServiceConsoles(this);this.resolve=this.search=this.choose=async()=>{throw Error('旧音乐规则插件请更新为独立音乐中心扩展')};this.hubTicket=randomBytes(32).toString('hex');this.live=new Map();this.summaries=new Map();this.tickets=new Map();this.root=s.pluginRoot||path.join(s.dataDir,'tongping robot');s.db.exec("DELETE FROM peers WHERE user_id IN (SELECT user_id FROM room_robots);DELETE FROM sessions WHERE user_id IN (SELECT user_id FROM room_robots);DELETE FROM room_robots;");this.focusTrackers=new Map()}
 get video(){return this.videoPublisher??=new RobotVideo(this);}
 async user(){const user=await localUser(this.s);if(!user)throw fail('请先登录',401);return user}
 folder(userId){return noLinks(this.root,path.join(this.root,userId))}
 summary(row){if(this.summaries.has(row.sha256))return this.summaries.get(row.sha256);const p=JSON.parse(row.package),result={id:p.id,name:p.name,version:p.version,description:p.description,author:p.author,format:p.format,permissions:p.permissions,commands:p.commands.map(c=>typeof c==='string'?c:c.prefix),sha256:row.sha256,inspection:inspectPlugin(row.package)};this.summaries.set(row.sha256,result);while(this.summaries.size>128)this.summaries.delete(this.summaries.keys().next().value);return result}

 async list({room,scope}={}){
  const user=await this.user();
  for(const row of this.s.db.prepare('SELECT id,package FROM robot_library WHERE owner=?').all(user.id)){
   const plugin=JSON.parse(row.package),file=plugin.format==='tongpin-plugin-v2'?path.join(row.id,'manifest.json'):row.id+'.tprobot';
   if(!existsSync(noLinks(this.root,path.join(this.root,user.id,file))))this.s.db.prepare('DELETE FROM robot_library WHERE owner=? AND id=?').run(user.id,row.id);
  }
  const library=this.s.db.prepare('SELECT * FROM robot_library WHERE owner=? ORDER BY created DESC').all(user.id).map(r=>this.summary(r));
  let attached=[],canManage=false,error='';
  if(room){
   if(this.s.target&&scope!=='local'){
    const result=await this.remote('list',{room});attached=result.attached;
    error=attached.some(r=>r.canConsole)?'共享控制台已由服务器授权，可在频道机器人中打开。':'此频道的机器人由房主所在电脑运行。可以下载频道插件到自己的机器人库。';
   }else{
    const target=this.access(user,room);canManage=target.owner===user.id;attached=this.attached(room);
   }
  }
  const groups=this.s.db.prepare("SELECT id,name FROM channel_groups WHERE room_id=? AND kind='text' ORDER BY created,id");
  const rooms=this.s.db.prepare('SELECT id,name,status,network_mode,default_lounge_name AS defaultName FROM rooms WHERE owner=? ORDER BY created DESC').all(user.id)
   .map(channel=>({...channel,groups:groups.all(channel.id)}));
  return{library,rooms,attached,canManage,error,folder:this.folder(user.id),format:'tongpin-robot-v1'};
 }
 access(user,id){const scope=channelScope(this.s.db,id);const r=this.s.db.prepare('SELECT r.*,m.role FROM rooms r JOIN members m ON m.room_id=r.id WHERE r.id=? AND m.user_id=?').get(scope.room,user.id);if(!r)throw fail('你不在此频道',403);if(!canAccessScope(this.s.db,scope.room,scope.group,user.id))throw fail('你没有访问这个分组的权限',403);return {...r,group:scope.group,groupName:scope.name}}
 attached(room){return this.s.db.prepare('SELECT * FROM room_robots WHERE room_id=?').all(room).map(r=>{const p=JSON.parse(r.package),live=this.live.get(room+':'+r.robot_id);return{id:r.robot_id,name:p.name,version:p.version,user_id:r.user_id,peer_id:r.peer_id,playing:live?.current?.title||'',queue:live?.queue.map(t=>t.title)||[],queueSize:live?.external?live.centerState?.queueSize||0:live?.queue.length||0,panel:!!p.panel,audio:!!p.permissions?.audio,services:p.permissions?.services||[],settings:!!p.permissions?.settings,status:live?.error||(live?.current?(live.playing?'正在播放':'正在加载音轨'):(p.permissions?.audio?'等待播放':'等待指令'))}})}
 async panel(data={},{remotePanel=false}={}){if(data.action==='close-console')return this.consoles.release(data);if(data.action==='close-plugin-console')return this.panels.release(data);const user=await this.user(),value=data.scope!=='local'&&this.s.target?await this.remote('panel',data):await this.panels.action(user,data,{remotePanel});if(!data.action||data.action==='open')return value.serviceConsole?this.consoles.open(data,value,{remotePanel}):this.panels.openWindow(data,value);return value}

 async install({package:raw,expectedSha,folder=false,proof,serviceTicket,service}={},update){
  const user=update?.user||await this.user(),pkg=robotPackage(raw),p=pkg.value;
  if(update&&this.s.db.prepare('SELECT sha256 FROM robot_library WHERE owner=? AND id=?').get(user.id,p.id)?.sha256!==update.installedSha)
   throw fail('本机插件已更改，请重新检查更新',409);
  if(folder&&(p.format!=='tongpin-plugin-v2'||expectedSha!==pkg.sha256))throw Error('请选择已检查的机器人插件文件夹');
  const managed=this.musicCenter.managed,packages=managed.packages;
  let prepare;
  if(serviceTicket){
   if(!p.panel?.webRoot||!p.permissions.connector)throw fail('此插件未声明带服务的控制台');
   prepare=packages.use(user.id,serviceTicket,pkg);
  }else if(service&&(p.panel||p.privatePanel))prepare=packages.usePanel(service,pkg);
  else if(p.panel||p.privatePanel)throw fail('私密控制台需要可信发布者签名，请导入完整插件',403);
  if((update||p.panel||p.privatePanel)&&[...this.live.values()].some(live=>live.owner===user.id&&live.id===p.id))throw fail('请先将旧版插件移出所有运行频道再更新',409);
  if(this.removing.has(user.id+':'+p.id))throw Error('插件正在删除，请稍候');
  if(expectedSha!==undefined&&expectedSha!==pkg.sha256)throw Error('插件校验值已改变，请重新检查后导入');
  const save=()=>this.s.db.prepare('INSERT INTO robot_library VALUES(?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET package=excluded.package,sha256=excluded.sha256').run(user.id,p.id,pkg.text,pkg.sha256,Date.now());
  let installation;
  if(p.format==='tongpin-plugin-v2')installation=installPluginFolder(this,user,pkg,proof,save,prepare);
  else{
   const dir=this.folder(user.id);mkdirSync(dir,{recursive:true});
   writeFileSync(noLinks(dir,path.join(dir,p.id+'.tprobot')),pkg.text);save();
  }
  if(serviceTicket)packages.discard(serviceTicket);
  return {...await this.list(),installation};
 }
 async reload({id}={}){const user=await this.user(),dir=noLinks(this.root,path.join(this.root,user.id)),row=this.s.db.prepare('SELECT * FROM robot_library WHERE owner=? AND id=?').get(user.id,id);if(!row)throw Error('机器人不存在');const old=robotPackage(row.package).value;if(old.format!=='tongpin-plugin-v2')throw Error('旧规则包请重新导入更新');if(old.panel||old.privatePanel)throw Error('带私密控制台的插件请用签名发行文件夹更新');const next=readPluginFolder(dir,id);if(JSON.stringify(next.value.permissions)!==JSON.stringify(old.permissions)||old.messageMode==='commands'&&next.value.messageMode!=='commands')throw Error('权限有变化，请重新导入文件夹并确认新权限');if(next.value.id!==id)throw Error('插件ID不能通过重新载入更改');await this.install({package:next.text});return this.list()}
 async remove({id}={}){const user=await this.user();if([...this.live.values()].some(r=>r.owner===user.id&&r.id===id))throw Error('请先从频道移除这个机器人');const row=this.s.db.prepare('SELECT * FROM robot_library WHERE owner=? AND id=?').get(user.id,id);if(!row)throw Error('机器人不存在');const p=robotPackage(row.package),removalKey=user.id+':'+id;if(this.removing.has(removalKey))throw Error('插件正在删除');this.removing.add(removalKey);try{const base=this.folder(user.id);for(const target of [path.join(base,p.value.id),path.join(this.root,'data',user.id,p.value.id),path.join(this.root,'private',user.id,p.value.id)]){const absolute=noLinks(this.root,path.resolve(target));if(!absolute.startsWith(path.resolve(this.root)+path.sep))throw Error('插件删除路径无效');if(existsSync(absolute))await removeTree(absolute,{recursive:true,force:false,maxRetries:3,retryDelay:100})}const packfile=noLinks(this.root,path.join(base,p.value.id+'.tprobot'));if(existsSync(packfile))unlinkSync(packfile);const pairing=this.musicCenter.file(user.id,p.value.id);if(existsSync(pairing))unlinkSync(pairing);this.s.db.prepare('DELETE FROM robot_library WHERE owner=? AND id=?').run(user.id,id);this.s.db.prepare('DELETE FROM robot_connector_routes WHERE owner=? AND robot_id=?').run(user.id,id);this.s.db.prepare('DELETE FROM robot_policies WHERE robot_id=? AND room_id IN(SELECT id FROM rooms WHERE owner=?)').run(id,user.id);for(const map of [this.diagnostics.logs,this.diagnostics.lastErrors])for(const key of map.keys())if(key.endsWith(':'+id))map.delete(key);this.summaries.delete(row.sha256);return this.list()}finally{this.removing.delete(removalKey)}}
 async relocate({room,peer,group,actor}){
  const live=[...this.live.values()].find(item=>item.channel===room&&item.peer===peer);
  if(!live||live.group===group)throw fail('机器人已移动或离线',409);
  if(live.starting)throw fail('机器人正在启动，请稍后再移动',409);
  const db=this.s.db,member=this.access({id:actor},room),previous=live.room,next=group||room,id=live.id,now=Date.now();
  if(member.owner!==actor&&member.role!=='admin')throw fail('只有房主或管理员可以移动成员',403);
  this.s.permissionPolicy?.require(actor,room,'moveMember');
  this.s.permissionPolicy?.require(actor,room,'robotManage');
  if(!canAccessScope(db,room,live.group,actor,false)||!canAccessScope(db,room,group,actor,false))throw fail('你没有访问此房间的权限',403);
  if(member.status!=='active'||!db.prepare('SELECT 1 FROM peers WHERE id=? AND room_id=? AND seen>?').get(peer,room,now-65000))throw fail('机器人已移动或离线',409);
  if(live.plugin?.pending?.size||this.s.roomMusicPlayer?.busy.has(previous))throw fail('机器人正在处理指令，请稍后再移动',409);
  if(this.live.has(next+':'+id)||db.prepare('SELECT 1 FROM server_robot_bindings WHERE room_id=? AND robot_id=? AND enabled=1').get(next,id))throw fail('此机器人已经在目标房间中',409);
  if(live.p.permissions.connector&&this.musicCenter.audioConflict(live,next))throw fail('目标房间已有音频扩展连接',409);
  const destinationPolicy=this.policy.options(next,id);
  if(live.current&&(destinationPolicy.audio===false||live.external&&destinationPolicy.connector===false))throw fail('目标房间已关闭机器人的音频权限，无法保持播放并移动',409);
  const cursor=db.prepare('SELECT COALESCE(MAX(id),0) n FROM events WHERE room_id=? AND group_id=?').get(room,group).n;
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare('UPDATE room_robots SET room_id=? WHERE room_id=? AND robot_id=? AND peer_id=?').run(next,previous,id,peer);
   db.prepare('UPDATE peers SET voice_group=?,temporary_group=0,music_source=CASE WHEN music<>0 THEN ? ELSE music_source END WHERE id=?').run(group,musicTag(live.current?.title||'',now),peer);
   db.prepare('INSERT OR IGNORE INTO robot_policies(room_id,robot_id,settings) SELECT ?,robot_id,settings FROM robot_policies WHERE room_id=? AND robot_id=?').run(next,previous,id);
   db.prepare('INSERT INTO server_robot_bindings(room_id,robot_id,enabled,created) SELECT ?,robot_id,enabled,created FROM server_robot_bindings WHERE room_id=? AND robot_id=? AND enabled=1 ON CONFLICT(room_id,robot_id) DO UPDATE SET enabled=1').run(next,previous,id);
   db.prepare('DELETE FROM server_robot_bindings WHERE room_id=? AND robot_id=?').run(previous,id);
   db.prepare('DELETE FROM robot_connector_routes WHERE room_id=? AND robot_id=?').run(next,id);
   db.prepare('UPDATE robot_connector_routes SET room_id=? WHERE room_id=? AND robot_id=?').run(next,previous,id);
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
  this.live.delete(previous+':'+id);
  this.policy.cache.delete(next+':'+id);
  this.attachments.cancel(live);
  this.video.stop(live);
  live.room=next;live.group=group;live.cursor=cursor;live.movedAt=now;live.focusStarted=now;
  this.live.set(next+':'+id,live);
  if(![...this.live.values()].some(other=>other.room===previous))this.focusTrackers.delete(previous);
  for(const map of [this.diagnostics.logs,this.diagnostics.lastErrors])if(map.has(previous+':'+id)){map.set(next+':'+id,map.get(previous+':'+id));map.delete(previous+':'+id)}
  this.s.moveRobotMedia(peer,group);
  this.musicCenter.relocate(live,previous);
  this.s.broadcastPresence();
 }
 async attach({room,id,launch=true,scope}={}){
  const user=await this.user();
  if(this.s.target&&scope!=='local')throw Error('请由房主在开房电脑添加机器人');
  const r=this.access(user,room),db=this.s.db;
  if(r.owner!==user.id)throw fail('只有房主可以运行本机机器人',403);
  if(r.status!=='active')throw Error('频道已停止');
  const row=db.prepare('SELECT * FROM robot_library WHERE owner=? AND id=?').get(user.id,id);
  if(!row)throw Error('请先导入机器人');
  const duplicate=db.prepare('SELECT 1 FROM room_robots WHERE room_id=? AND robot_id=?');
  const count=db.prepare('SELECT COUNT(*) n FROM peers WHERE room_id=? AND seen>?');
  const ensureSpace=max=>{if(max&&count.get(r.id,Date.now()-65000).n>=max)throw Error('频道人数已满，请先增加人数上限')};
  if(duplicate.get(room,id))throw Error('此机器人已经在目标房间中');
  ensureSpace(r.max_members);
 await this.s.ensureRoomHost(r.id);if(this.removing.has(user.id+':'+id)||db.prepare('SELECT sha256 FROM robot_library WHERE owner=? AND id=?').get(user.id,id)?.sha256!==row.sha256)throw Error('插件已更改或正在删除，请重新操作');
 const p=robotPackage(row.package),needsSignature=p.value.panel||p.value.privatePanel,signed=needsSignature?this.musicCenter.managed.installed(user.id,id,p.sha256):null;
 if(needsSignature&&!signed)throw fail('私密控制台需要可信发布者签名，请重新导入完整插件',403);
 const uid=randomUUID(),peer=randomUUID(),ticket=randomBytes(32).toString('hex'),session=hash(randomBytes(32)),now=Date.now();
 let wireRoom;
 db.exec('BEGIN IMMEDIATE');
 try{
  const current=db.prepare('SELECT owner,status,max_members FROM rooms WHERE id=?').get(r.id);
  if(!current||current.owner!==user.id||current.status!=='active')throw Error('频道状态或房主身份已经变化');
  if(!canAccessScope(db,r.id,r.group,user.id))throw Error('分组已删除');
  if(duplicate.get(room,id))throw Error('此机器人已经在目标房间中');
  ensureSpace(current.max_members);
  db.prepare('INSERT INTO users(id,name,email,salt,hash) VALUES(?,?,?,?,?)').run(uid,p.value.name,uid+'@robot.invalid',randomUUID(),hash(randomBytes(32)));
  db.prepare('INSERT INTO members(user_id,room_id,joined,role) VALUES(?,?,?,?)').run(uid,r.id,now,'robot');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(session,uid,now+86400000);
  const hasAudio=canPlayAudio(p.value);
  db.prepare('INSERT INTO peers(id,user_id,room_id,seen,mic,music,deaf,client_protocol,music_source,voice_group) VALUES(?,?,?,?,?,0,1,3,?,?)').run(peer,uid,r.id,now,Number(hasAudio),hasAudio?p.value.name:'',r.group);
  db.prepare('INSERT INTO room_robots VALUES(?,?,?,?,?,?)').run(room,id,uid,peer,p.text,now);
  wireRoom=db.prepare('SELECT wire_room FROM robot_connector_routes WHERE room_id=? AND robot_id=?').get(room,id)?.wire_room;
  if(!wireRoom){
   wireRoom=db.prepare('SELECT 1 FROM robot_connector_routes WHERE owner=? AND robot_id=? AND wire_room=?').get(user.id,id,room)?randomUUID():room;
   db.prepare('INSERT INTO robot_connector_routes(owner,channel_id,room_id,robot_id,wire_room) VALUES(?,?,?,?,?)').run(user.id,r.id,room,id,wireRoom);
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
 const live={id,room,wireRoom,channel:r.id,group:r.group,owner:user.id,user:uid,peer,ticket,session,launchHub:launch,p:p.value,packageHash:p.sha256,managedStartup:!!signed?.archive&&!!p.value.permissions.services?.length,queue:[],current:null,revision:0,cursor:db.prepare('SELECT COALESCE(MAX(id),0) n FROM events WHERE room_id=? AND group_id=?').get(r.id,r.group).n,cooldowns:new Map(),deadline:now+(p.value.permissions?.services?.length?120000:20000)};this.live.set(room+':'+id,live);this.tickets.set(ticket,live);if(!this.timer){this.timer=setInterval(()=>void this.tick(),800);this.timer.unref()}if(p.value.format==='tongpin-plugin-v2'){live.plugin=new PluginHost(this,live);
 live.starting=live.managedStartup;
 void live.plugin.event('start',{}).catch(e=>{
  this.reportError(live,e,'start');
  if(live.managedStartup){
   live.startupError=this.diagnostics.safe(live,String(e.message||e).split(/\r?\n/,1)[0].replace(/^Error:\s*/,''));
   live.error='插件服务启动失败 · '+live.startupError;
  }
 }).finally(()=>{live.starting=false})}
 this.s.broadcastPresence();
 if(launch)try{await this.ensureHub()}catch(error){if(this.tickets.get(live.ticket)===live)this.stop(live);throw error}
 return this.list({room,scope});
 }
 ensureHub(){
  if(this.closed||this.hubChild||Date.now()<(this.hubRetryAt||0))return;
  if(!this.hubStarting)this.hubStarting=this.startHub().finally(()=>{this.hubStarting=null});
  return this.hubStarting;
 }
 async startHub(){
  const retry=()=>{this.hubFailures=Math.min(5,(this.hubFailures||0)+1);this.hubRetryAt=Date.now()+Math.min(12000,500*2**this.hubFailures)};
  let child;
  try{
   child=this.s.platformRuntime?await this.s.platformRuntime.start(this.s):spawn(path.join(this.s.root,'RobotWindow.exe'),[this.s.gatewayOrigin+'/robot-page#'+this.hubTicket,path.join(this.s.dataDir,'robot-window'),String(process.pid)],{windowsHide:true,stdio:'ignore'});
  }catch(error){retry();throw error}
  if(this.closed||!this.live.size){child.kill();return}
  this.hubChild=child;
  const started=Date.now();
  const end=()=>{
   if(this.hubChild!==child)return;
   this.hubChild=null;
   if(Date.now()-started>30000)this.hubFailures=0;
   retry();
   for(const live of [...this.live.values()]){
    if(live.managedStartup&&live.external){
     // The decoder and its queue live in the connector. Only reopen the encoder.
     this.diagnostics.record(live,'audio-reconnect','机器人音频进程已断开，正在恢复');
     live.socket?.terminate();live.externalSocket?.terminate();continue;
    }
    this.say(live,'机器人运行时已结束，请从机器人库重新添加');this.stop(live);
   }
  };
  child.once('error',end);child.once('exit',end);
 }
 maintainPresence(live){
  const peer=this.s.db.prepare("SELECT p.id,r.status FROM peers p JOIN rooms r ON r.id=p.room_id WHERE p.id=?").get(live.peer),now=Date.now();
  if(!peer||peer.status!=='active')return false;
  const healthyPlugin=live.plugin&&now-live.plugin.lastSeen<16000;
  let repairing=false;
  if(live.managedStartup&&live.external){
   live.encoderMissingAt=live.socket?.readyState===1?0:live.encoderMissingAt||now;
   repairing=live.encoderMissingAt>0&&now-live.encoderMissingAt<90000;
  }
  if(!live.socket&&!healthyPlugin&&!repairing&&now>live.deadline)return false;
  if(!live.socket&&(healthyPlugin||repairing))this.s.db.prepare('UPDATE peers SET seen=? WHERE id=? AND seen<?').run(now,live.peer,now-5000);
  return true;
 }
 stop(live){if(!this.live.delete(live.room+':'+live.id))return;this.video.stop(live);this.attachments.cancel(live);const teardown=live.p.permissions.connector?this.musicCenter.detach(live):undefined;this.tickets.delete(live.ticket);live.plugin?.close();live.socket?.close(1000,'机器人已离开');if(![...this.live.values()].some(other=>other.room===live.room))this.focusTrackers.delete(live.room);if(!this.live.size){clearInterval(this.timer);this.timer=null;if(this.hubChild){const child=this.hubChild;this.hubChild=null;child.kill()}}this.s.db.prepare('DELETE FROM peers WHERE id=?').run(live.peer);this.s.db.prepare('DELETE FROM sessions WHERE token=?').run(live.session);this.s.db.prepare('DELETE FROM members WHERE room_id=? AND user_id=?').run(live.channel,live.user);this.s.db.prepare('DELETE FROM room_robots WHERE room_id=? AND robot_id=?').run(live.room,live.id);this.s.broadcastPresence();return teardown}
 async detach({room,id,scope}={}){const user=await this.user();if(this.s.target&&scope!=='local')throw Error('请由房主移除，管理员可以在成员列表踢出机器人');const r=this.access(user,room);if(r.owner!==user.id&&r.role!=='admin')throw fail('只有房主或管理员可移除机器人',403);const live=this.live.get(room+':'+id);if(live)this.stop(live);return this.list({room,scope})}
 complete(live){
  if(this.live.get(live.room+':'+live.id)!==live)return;
  // A completed robot must stay out when the dedicated server restores bindings.
  if(this.s.dedicated)this.s.db.prepare('UPDATE server_robot_bindings SET enabled=0 WHERE room_id=? AND robot_id=?').run(live.room,live.id);
  return this.stop(live);
 }
 reportError(live,error,kind='error'){
  this.diagnostics.record(live,kind,error?.message||String(error));
  if(error?.code==='PLUGIN_REQUEST_TIMEOUT'){this.say(live,error.message);return}
  live.error='插件操作失败，请在开发者模式查看诊断';this.say(live,'插件操作失败，请在机器人设置开启开发者模式查看诊断。');
 }
 say(live,text){if(!this.policy.allow(live,'chat'))return;if(!this.live.has(live.room+':'+live.id)||!this.s.db.prepare('SELECT 1 FROM rooms WHERE id=?').get(live.channel))return;const now=Date.now(),data={text:String(text).slice(0,2000)},id=Number(this.s.db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) VALUES(?,?,?,'message',?,?,?)").run(live.channel,live.user,live.peer,JSON.stringify(data),now,live.group).lastInsertRowid);this.s.files.emit(live.channel,{id,room_id:live.channel,group_id:live.group,user_id:live.user,peer_id:live.peer,type:'message',name:live.p.name,data,created:now});this.s.files.scheduleFlush(live.channel)}
 async tick(){
  if(this.working||this.closed||!this.live.size)return;
  this.working=true;
  try{
   this.musicCenter.tick();
   if(!this.hubChild&&[...this.live.values()].some(live=>live.launchHub))void this.ensureHub()?.catch(()=>{});
   for(const live of [...this.live.values()]){
    if(!this.maintainPresence(live)){this.stop(live);continue}
    if(live.video?.size)this.video.maintain(live);
    let tracker=this.focusTrackers.get(live.room);
    if(!tracker){tracker=new MusicFocus();this.focusTrackers.set(live.room,tracker)}
    const peers=this.s.db.prepare("SELECT p.id,p.mic,p.music,p.music_source,m.role,m.media_locks FROM peers p JOIN members m ON p.user_id=m.user_id AND p.room_id=m.room_id WHERE p.room_id=? AND p.voice_group=? AND p.seen>?").all(live.channel,live.group,Date.now()-65000);
    const focus=tracker.update(peers);
    if(live.current&&focus!==live.peer){
     if(live.external)void this.musicCenter.stop(live).catch(()=>{});
     live.generation=(live.generation||0)+1;live.queue=[];this.select(live,null);
     this.say(live,'其他播放者已接管，机器人播放已结束，队列已清空。');
    }
    if(!live.external&&live.current&&!live.playing&&Date.now()>live.startDeadline){this.say(live,'音轨加载超时，未开始播放：'+live.current.title);this.next(live)}
    this.s.db.prepare('UPDATE sessions SET expires=? WHERE token=? AND expires<?').run(Date.now()+86400000,live.session,Date.now()+3600000);
    const events=this.s.db.prepare("SELECT id,user_id,data FROM events WHERE room_id=? AND group_id=? AND id>? AND type='message' ORDER BY id LIMIT 100").all(live.channel,live.group,live.cursor);
    for(const event of events){
     live.cursor=event.id;
     if(event.user_id===live.user||this.s.db.prepare('SELECT 1 FROM room_robots WHERE user_id=?').get(event.user_id))continue;
     const message=String(JSON.parse(event.data).text||'');
     if(Date.now()-(live.cooldowns.get(event.user_id)||0)<1500)continue;
     if(live.plugin){
      if(!pluginAcceptsMessage(live.p,message))continue;
      live.cooldowns.set(event.user_id,Date.now());
      const member=this.s.db.prepare('SELECT u.name,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.room_id=? AND u.id=?').get(live.channel,event.user_id);
      if(member)void live.plugin.event('message',{text:message,id:event.id,user:{id:event.user_id,name:member.name,role:member.role},room:{id:live.room}}).catch(error=>this.reportError(live,error,'message'));
      continue;
     }
     const text=message.trim(),cmd=parseRobotCommand(text),plain=!/^[!！]/.test(text)&&text.length>0&&text.length<=120&&live.p.plainText;
     const rule=cmd?live.p.commands.find(command=>command.prefix===cmd.prefix):plain?{action:live.p.plainText}:null;
     if(!rule)continue;
     live.cooldowns.set(event.user_id,Date.now());
     void this.command(live,rule,cmd?cmd.argument:text,event.user_id).catch(error=>{live.error=error.message;this.say(live,error.message)});
    }
   }
  }finally{this.working=false}
 }
 async command(live,rule,arg,requester=live.owner){
  if(rule.action==='chat.reply'){this.say(live,rule.text.replaceAll('{args}',arg));return}
  if(rule.action==='music.stop'){live.generation=(live.generation||0)+1;live.queue=[];this.select(live,null);this.say(live,'播放已停止，队列已清空');return}
  if(rule.action==='music.skip'){live.generation=(live.generation||0)+1;this.next(live);return}
  if(rule.action==='music.queue'){this.say(live,(live.current?(live.playing?'正在播放：':'正在加载：')+live.current.title:'当前没有播放')+'\n队列：'+(live.queue.map((t,i)=>(i+1)+'. '+t.title).join('\n')||'空'));return}
  if(live.resolving)throw Error('正在查找上一首歌曲，请稍候');if(live.queue.length>=50)throw Error('播放队列已满');
  const generation=live.generation||0,valid=()=>this.live.get(live.room+':'+live.id)===live&&(live.generation||0)===generation;live.resolving=true;live.error='';
  try{
   if(rule.action==='music.results.v1'){const rows=await this.search(arg);if(!valid())return;live.searches||=new Map();for(const[key,value]of live.searches)if(Date.now()-value.at>600000)live.searches.delete(key);if(live.searches.size>=64)live.searches.delete(live.searches.keys().next().value);live.searches.set(requester,{at:Date.now(),rows});this.say(live,'B站搜索结果（视频标题 / UP主）：\n'+rows.map((t,i)=>(i+1)+'. '+t.title+' / '+t.artist).join('\n')+'\n发送 !pick 序号 选择；10分钟内有效，仅使用你自己的搜索结果。');return}
   this.say(live,'正在查找音源：'+String(arg).slice(0,120));let track;
   if(rule.action==='music.pick.v1'){const found=live.searches?.get(requester),index=Number(arg);if(!found||Date.now()-found.at>600000||!/^\d+$/.test(arg)||!Number.isInteger(index)||!found.rows[index-1])throw Error('请先 !search 歌名，再 !pick 结果序号（10分钟内）');track=await this.choose(found.rows[index-1])}else track=await this.resolve(rule.action,arg);
   if(!valid())return;track.requester=requester;if(live.current){live.queue.push(track);this.say(live,'已加入队列 #'+live.queue.length+'：'+track.title+'〔'+(track.source||track.platform)+'〕')}else{this.select(live,track);this.say(live,'已找到音源，正在加载：'+track.title+'〔'+(track.source||track.platform)+'〕')}
  }catch(e){if(valid())throw e}finally{live.resolving=false}
 }
 select(live,track){if(track&&!this.policy.allow(live,'audio'))throw fail('此机器人已关闭音频权限');live.current=track;live.revision++;live.playing=false;live.error='';live.startDeadline=Date.now()+45000;this.status(live)}
 status(live){live.focusStarted=Date.now();this.s.db.prepare('UPDATE peers SET music=?,music_source=? WHERE id=?').run(live.current?1:0,musicTag(live.current?.title||'',live.focusStarted),live.peer);this.s.broadcastPresence()}
 next(live){const previous=live.current;if(live.plugin&&previous)void live.plugin.event('trackEnd',{track:{title:previous.title,data:previous.data||null}}).catch(()=>{});this.select(live,live.queue.shift()||null);if(live.current)this.say(live,'正在加载下一首：'+live.current.title)}
 async remote(action,data){const user=await this.user(),target=this.s.target;await ensureRemote(this.s,user);if(this.s.target!==target)throw Error('频道入口已改变，请重新打开');const r=await this.s.remoteRequest(target,'/api/robots/'+action,{method:'POST',cookie:this.s.cookie(),body:Buffer.from(JSON.stringify(data)),timeout:action==='panel'?28000:12000});const v=JSON.parse(r.body);if(r.status!==200)throw Object.assign(Error(v.error||'房主需要升级以支持机器人'),{status:r.status});return v}
 async export({id,room,scope}={}){const user=await this.user();if(room&&this.s.target&&scope!=='local')return this.remote('export',{id,room});if(room){this.access(user,room);const row=this.s.db.prepare('SELECT package FROM room_robots WHERE room_id=? AND robot_id=?').get(room,id);if(!row)throw Error('机器人已离开频道');return{package:row.package}}const row=this.s.db.prepare('SELECT package FROM robot_library WHERE owner=? AND id=?').get(user.id,id);if(!row)throw Error('机器人不存在');return{package:row.package,service:this.musicCenter.managed.installed(user.id,id,robotPackage(row.package).sha256)?.descriptor}}
 async api(req,res,cookie){try{const user=this.s.files.user(cookie),data=JSON.parse((await this.s.body(req,req.url==='/api/robots/panel'?1500000:50000)).toString());if(['/api/robots/policy','/api/robots/console','/api/robots/panel','/api/robots/debug'].includes(req.url)){const r=this.access(user,req.url==='/api/robots/panel'&&data.instance?.channel?data.instance.channel:data.room);if(r.network_mode==='lan'&&!this.s.isLocalNetwork(req.socket.remoteAddress||''))throw fail('此频道仅限局域网',403)}let value;if(req.url==='/api/robots/debug'){value=await this.diagnostics.action(user,data)}else if(req.url==='/api/robots/policy'){value=await this.policy.action(user,data)}else if(req.url==='/api/robots/panel'){value=await this.panels.action(user,data)}else if(req.url==='/api/robots/console'){this.access(user,data.room);if(!this.s.sharedMusicConsole)throw fail('此房主未启用服务端共享控制台',403);value=await this.s.sharedMusicConsole.action(user,data)}else if(req.url==='/api/robots/playback'){const access=this.access(user,data.room);if(access.network_mode==='lan'&&!this.s.isLocalNetwork(req.socket.remoteAddress||''))throw fail('此频道仅限局域网',403);value=await this.s.roomMusicPlayer.action(user,data)}else if(req.url==='/api/robots/list'){const access=this.access(user,data.room);if(access.network_mode==='lan'&&!this.s.isLocalNetwork(req.socket.remoteAddress||''))throw fail('此频道仅限局域网',403);value={attached:this.attached(data.room).map(r=>({...r,canConfigure:this.s.permissionPolicy?this.s.permissionPolicy.effective(user.id,access.id).robotManage:access.owner===user.id,canConsole:!!(this.s.permissionPolicy?.effective(user.id,access.id).musicConsole||this.s.permissionPolicy?.effective(user.id,access.id).robotManage)}))}}else if(req.url==='/api/robots/export'){const access=this.access(user,data.room);if(access.network_mode==='lan'&&!this.s.isLocalNetwork(req.socket.remoteAddress||''))throw fail('此频道仅限局域网',403);const row=this.s.db.prepare('SELECT package FROM room_robots WHERE room_id=? AND robot_id=?').get(data.room,data.id);if(!row)throw Error('机器人已离开');value={package:row.package}}else throw fail('机器人操作不存在',404);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))}catch(e){res.writeHead(e.status||400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}))}}
 async native(req,res,u){
  if(u.pathname==='/robot-hub-state'){if(u.searchParams.get('ticket')!==this.hubTicket)throw fail('机器人授权无效',401);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({tickets:[...this.tickets.keys()]}));return}
  const live=this.tickets.get(u.searchParams.get('ticket'));if(!live)throw fail('机器人授权已失效',401);
  if(u.pathname==='/robot-plugin-package'){if(!live.plugin)throw Error('不是代码插件');res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({code:live.p.files[live.p.entry],managedStartup:live.managedStartup,developer:!!this.policy.options(live.room,live.id).developer}));return}
  if(u.pathname==='/robot-plugin-state'){if(!live.plugin)throw Error('不是代码插件');res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(live.plugin.state(u.searchParams.get('after'))));return}
  if(u.pathname==='/robot-plugin-rpc'){if(req.method!=='POST'||!live.plugin)throw Error('无效插件调用');const data=JSON.parse((await this.s.body(req)).toString());const result=await live.plugin.rpc(data);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result??null));return}
  if(u.pathname==='/robot-state'){
   const revision=String(live.revision);if(u.searchParams.has('playbackError'))live.error=String(u.searchParams.get('playbackError')).slice(0,160);
   if(live.current&&u.searchParams.get('failed')===revision){this.say(live,'播放失败：'+live.current.title+'。'+(live.error||'音源被平台拒绝或无法解码，请换一个结果；不会虚报播放成功'));this.next(live)}
   else if(live.current&&u.searchParams.get('ended')===revision)this.next(live);
   else if(live.current&&live.socket&&!live.playing&&u.searchParams.get('playing')===revision){live.playing=true;this.say(live,'正在播放：'+live.current.title+'〔'+(live.current.source||live.current.platform)+'〕')}
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({audio:canPlayAudio(live.p),centerService:!!live.p.permissions?.services?.length,external:!!live.external,room:live.room,peer:live.peer,plugin:!!live.plugin,revision:live.revision,title:live.current?.title||'',url:!live.external&&live.current?'/robot-audio?'+new URLSearchParams({ticket:live.ticket,revision:String(live.revision)}):null}));return;
  }
  if(u.pathname==='/robot-audio'){
   const revision=live.revision;if(!live.current||u.searchParams.get('revision')!==String(revision))throw fail('歌曲已切换',409);
   try{
    const track=live.current;if(track.verifiedAt&&Date.now()-track.verifiedAt>180000){track.refreshing||=(live.plugin?live.plugin.refresh(track):Promise.reject(Error('请更新旧音乐插件'))).finally(()=>{delete track.refreshing});const fresh=await track.refreshing;if(live.current!==track||live.revision!==revision)throw fail('歌曲已切换',409);Object.assign(track,fresh)}
    const remote=await robotFetch(track.url,{...(live.plugin?{allowHost:h=>live.p.permissions.network.some(d=>d.startsWith('*.')?h.endsWith(d.slice(1)):h===d)}:{}),headers:{...(track.headers||{}),...(req.headers.range?{Range:req.headers.range}:{})}});
    if(live.revision!==revision||req.destroyed||res.destroyed){remote.destroy();return}res.on('close',()=>remote.destroy());const headers={'Content-Type':remote.headers['content-type']||'audio/mpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};for(const name of['content-length','content-range','accept-ranges'])if(remote.headers[name])headers[name]=remote.headers[name];res.writeHead(remote.statusCode,headers);await pipeline(remote,res);return;
   }catch(e){if(live.revision===revision&&!req.destroyed)live.error=e.message;throw e}
  }
  throw fail('未知机器人请求',404);
 }
 socket(req,socket,head,wss){
  const url=new URL(req.url,this.s.gatewayOrigin),external=url.pathname==='/robot-external-pcm';
  const live=this.tickets.get(url.searchParams.get('ticket'));
  if(!live||(external?!!live.externalSocket:!!live.socket)){socket.destroy();return}
  if(external){
   if(!live.external){socket.destroy();return}
   wss.handleUpgrade(req,socket,head,ws=>{
    live.externalSocket=ws;
    if(live.pcmOpened&&live.socket?.musicGenerations){
     this.musicCenter.message({type:'pcm-control',room:live.room,action:live.centerState?.paused?'pause':'resume'});
    }
    live.pcmOpened=true;this.musicCenter.audioReady(live,true);
    ws.on('error',()=>{});ws.on('message',()=>ws.close(1008,'只读音频通道'));
    ws.once('close',()=>{if(live.externalSocket===ws){live.externalSocket=null;this.musicCenter.audioReady(live,false)}});
   });return;
  }
  wss.handleUpgrade(req,socket,head,ws=>{
   live.socket=ws;ws.musicGenerations=live.external&&url.searchParams.get('generations')==='1';
   this.s.acceptMedia(ws,{id:live.peer,user_id:live.user,room_id:live.channel,voice_group:live.group,sessionHash:live.session});
   ws.once('close',()=>{
    if(live.socket!==ws)return;
    live.socket=null;
    if(!live.external||this.closed)this.stop(live);
   });
  });
 }
 async close(){this.closed=true;clearInterval(this.timer);await this.consoles.close();await this.panels.close();await this.attachments.close();await this.musicCenter.close();for(const live of [...this.live.values()])this.stop(live)}
}
