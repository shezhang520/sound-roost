import {compactInvite,readCompactInvite} from './compact-invite.mjs';
import {channelInviteInput,compactInvitePattern,nativeInviteLink} from '../lib/channel-invite.mjs';
import {robotPackage} from './robot-format.mjs';
import {streamExtensionArchive} from './extension-package.mjs';
import {WatchControls} from './watch-controls.mjs';
import {listenerQuality,listenerNetworkHealth,chooseMusicPacket,validMusicVariant} from './music-routing.mjs';
import {requestedLiveProfile,chooseLivePacket} from './video-routing.mjs';
import {liveStreams,liveProfileSet,liveViewRequest,validLiveQuality} from '../lib/media-quality.mjs';
import {MUSIC_QUALITIES,musicQuality,musicQueueBytes} from '../lib/music-quality.mjs';
import {WatchSources,sharedVideo} from './watch-sources.mjs';
import {LocalRoomPorts,localRooms} from './local-rooms.mjs';
import {WatchRelay} from './watch-relay.mjs';
import {WatchMedia,videoURL} from './watch-media.mjs';
import {discoverLoadedVideo} from './watch-browser.mjs';
import {bilibiliEmbedError,bilibiliPageHosts,bilibiliShortHost,bilibiliShortURL,bilibiliVideo} from '../lib/watch-bilibili.mjs';
import {robotFetch} from './robot-net.mjs';
import {mediaForwarder,mediaReadyQueue} from './media-proxy-flow.mjs';
import {inspectPlugin} from './plugin-inspection.mjs';
import {Maintenance} from './maintenance.mjs';
import{RoomMusic}from'./room-music.mjs';
import {connectionSample} from '../lib/connection-health.mjs';
import {detectLanguage} from '../lib/locale-detection.mjs';
import {MediaTools} from './media-tools.mjs';
import {openTunnelBridge,quickTunnelHost,tunnelSocket} from './tunnel-transport.mjs';
import {P2PEntry,normalizeP2PLine} from './p2p-entry.mjs';
import {p2pHTTPPort,p2pTCPPort} from '../lib/p2p-providers.mjs';
import {mainCode,parseMain} from './main-service.mjs';
import {PluginUpdater} from './plugin-releases.mjs';
import {directoryCode,parseDirectory} from './friend-protocol.mjs';
import {Friends} from './friends.mjs';
import {Robots} from './robots.mjs';
import {AudioPreferences,channelAudioPreferences} from './audio-preferences.mjs';
import {diagnoseAudio} from './audio-status.mjs';
import {CaptureBridge} from './capture-bridge.mjs';
import {mediaPacket,blockedStream} from './media-security.mjs';
import {connectMediaUDP,listenMediaUDP} from './media-udp.mjs';
import {RobotMusicSender,RobotMusicReceiver} from './robot-music-udp.mjs';
import {SavedChannels} from './saved-channels.mjs';
import {DesktopInbox} from './desktop-inbox.mjs';
import {companionSkin,companionSkinAsset,companionSkinRequestLimit} from './companion-skin.mjs';
import {ActivityPreference} from './activity-preference.mjs';
import {StorageLocation,atomicJSON} from './storage-location.mjs';
import {ChannelArchives} from './channel-archives.mjs';
import {ChannelFileSources} from './channel-file-sources.mjs';
import {LocalChannelChat} from './local-channel-chat.mjs';
import {ChannelFiles,gatewayFiles} from './channel-files.mjs';
import {setupAccounts,gatewayAPI,ensureRemote,localUser,checkKnownRemoteSession} from './accounts.mjs';
import {OfflineStorage} from './offline-storage.mjs';
import {CaptionFeeds} from './caption-feeds.mjs';
import {defaultColorTheme,isColorTheme} from '../lib/color-theme.mjs';
import {gzip as gzipBuffer,createGunzip} from 'node:zlib';

import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import dgram from 'node:dgram';
import net from 'node:net';
import {createHash,randomBytes,randomUUID,X509Certificate} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,readFileSync,writeFileSync,readdirSync,statSync,renameSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {networkInterfaces} from 'node:os';
import {WebSocketServer,WebSocket} from 'ws';
import selfsigned from 'selfsigned';
import {handle} from '../lib/api.mjs';
import {readableGroup,TEXT_ONLY_GROUP} from '../lib/channel-groups.mjs';
import {pendingMove} from '../lib/channel-moves.mjs';
import {LocalWeather} from './local-weather.mjs';
import {AttachmentViewers} from './attachment-viewers.mjs';
import {normalizeCaption} from '../lib/desktop-caption.mjs';
import {VOICE_PRESSURE_BYTES,VOICE_QUEUE_BYTES} from '../lib/stream-stability.mjs';
import {MusicCapture} from './music.mjs';
import {connectionError,probeEndpoint} from './network.mjs';
import {SessionVault} from './vault.mjs';
import {UpdateLogin} from './update-login.mjs';
import {ClientUpdater} from './updates.mjs';
import {execFile} from 'node:child_process';
const digest=b=>createHash('sha256').update(b).digest('hex').toUpperCase();
const validFP=s=>/^[A-F0-9]{64}$/i.test(s);
const escapeCookie=s=>String(s||'').split(';')[0];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pruneMediaRoutes=new Set(['/api/room/enter','/api/room/leave','/api/room/kick','/api/room/remove-member','/api/room/membership/leave','/api/room/pause','/api/room/delete','/api/auth/recover','/api/auth/logout']);
const welcomePages=['home','friends','channels'];
const canReceiveVoice=readableGroup('p.voice_group','p.room_id','p.user_id','m.role','r.owner');
const presenceRoutes=new Set([...pruneMediaRoutes,'/api/room/media','/api/room/watch-presence','/api/room/role','/api/room/moderate','/api/auth/avatar','/api/auth/name','/api/auth/password','/api/auth/identity']);
const hydratedRoutes=new Set(['/api/room/enter','/api/room/state','/api/room/history','/api/room/chat-feed']);
const validPort=value=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=65535;
const portError=(error,port)=>Error(error.code==='EADDRINUSE'?'TCP '+port+' 已被其他程序占用，请换一个端口；原有设置保持不变':error.code==='EACCES'?'TCP '+port+' 无法使用，请选择其他端口或检查系统保留端口':'无法启用 TCP '+port+'：'+error.message);
export function parseInvite(value){
 const text=channelInviteInput(value);
 if(text.length>4000)throw Error('邀请内容过长');
 if(compactInvitePattern.test(text))return readCompactInvite(text);
 if(/^TP[123]-/i.test(text))return decodeInviteCode(text);
 const u=new URL(text);
 if(u.protocol!=='tongpin:'||u.hostname!=='join')throw Error('请粘贴完整频道码或声栖邀请地址');
 const address=u.searchParams.get('address')||'',port=Number(u.searchParams.get('port')||3781),fp=(u.searchParams.get('fp')||'').toUpperCase(),code=(u.searchParams.get('code')||'').toUpperCase();
 if(!address||address.length>253||/[\s\/@?#\\]/.test(address)||!Number.isInteger(port)||port<1||port>65535||!validFP(fp)||!/^(?:[A-F0-9]{10}|[A-F0-9]{32})$/.test(code))throw Error('邀请地址格式不完整，请让房主重新复制');
 const transport=u.searchParams.get('transport');
 if(transport&&transport!=='tunnel')throw Error('邀请线路类型不受支持');
 if(transport&&(!/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d-]{2,63}$/i.test(address)||(/^\d[\d.]*$/.test(address))))throw Error('WebSocket 邀请需要有效域名');
 if(!transport&&quickTunnelHost(address.toLowerCase()))throw Error('Cloudflare 临时域名需要 WebSocket 测试线路');
 return{address,port,fp,code,...(transport?{transport}:{})};
}
export function makeInvite({address,port,fp,code,transport}){return 'tongpin://join?'+new URLSearchParams({address,port:String(port),fp,code,...(transport?{transport}:{})}).toString()}
export function inviteLinks(entry,mode){
 const shortCode=compactInvite(entry,mode);
 return{url:makeInvite(entry),inviteCode:makeInviteCode(entry),shortCode,link:nativeInviteLink(shortCode)};
}
export function makeInviteCode(input){
 const {address,port,fp,code,transport}=parseInvite(makeInvite(input)),host=Buffer.from(address,'utf8');if(host.length>253)throw Error('入口域名过长');
 let payload;if(code.length===32){payload=Buffer.alloc(54+host.length);payload[0]=3;payload[1]=transport==='tunnel'?1:0;payload.writeUInt16BE(port,2);payload.writeUInt16BE(host.length,4);Buffer.from(fp,'hex').copy(payload,6);Buffer.from(code,'hex').copy(payload,38);host.copy(payload,54)}else{payload=Buffer.alloc(42+host.length);payload[0]=transport==='tunnel'?2:1;payload.writeUInt16BE(port,1);payload.writeUInt16BE(host.length,3);Buffer.from(fp,'hex').copy(payload,5);Buffer.from(code,'hex').copy(payload,37);host.copy(payload,42)}
 return 'TP'+payload[0]+'-'+Buffer.concat([payload,createHash('sha256').update(payload).digest().subarray(0,4)]).toString('base64url');
}
function decodeInviteCode(text){
 const encoded=text.replace(/\s/g,'').slice(4);if(encoded.length>600||!/^[A-Za-z0-9_-]+$/.test(encoded))throw Error('频道码不完整，请重新复制');
 const bytes=Buffer.from(encoded,'base64url');if(bytes.length<47||bytes.toString('base64url')!==encoded)throw Error('频道码不完整，请重新复制');
 const payload=bytes.subarray(0,-4),version=payload[0];if(version!==Number(text[2])||![1,2,3].includes(version)||!createHash('sha256').update(payload).digest().subarray(0,4).equals(bytes.subarray(-4)))throw Error('频道码校验失败，请重新完整复制');if(version===3){if(payload.length<55||payload[1]>1||payload.readUInt16BE(4)>253||payload.length!==54+payload.readUInt16BE(4))throw Error('频道码格式无效');return parseInvite(makeInvite({address:payload.subarray(54).toString('utf8'),port:payload.readUInt16BE(2),fp:payload.subarray(6,38).toString('hex').toUpperCase(),code:payload.subarray(38,54).toString('hex').toUpperCase(),...(payload[1]?{transport:'tunnel'}:{})}))}
 if(payload.length!==42+payload.readUInt16BE(3)||payload.readUInt16BE(3)>253)throw Error('频道码格式无效');return parseInvite(makeInvite({address:payload.subarray(42).toString('utf8'),port:payload.readUInt16BE(1),fp:payload.subarray(5,37).toString('hex').toUpperCase(),code:payload.subarray(37,42).toString('hex').toUpperCase(),...(version===2?{transport:'tunnel'}:{})}));
}
export function pinnedAgent(fingerprint,target){
 const short=target?.shortPin===true&&/^[a-f0-9]{32}$/i.test(fingerprint);
 if(!short&&!validFP(fingerprint))throw Error('缺少房主证书指纹');
 let expected=fingerprint.toUpperCase();
 const agent=new https.Agent({keepAlive:true,maxSockets:8,maxFreeSockets:4,timeout:20000}),opening=new Set(),destroy=agent.destroy.bind(agent);agent.destroy=()=>{for(const socket of opening)socket.terminate();opening.clear();destroy()};
 agent.createConnection=(options,callback)=>{
  let done=false;
  const finish=(err,socket)=>{if(done)return;done=true;callback(err,socket)};
  const begin=stream=>{
   const socket=tls.connect({...options,...(stream?{socket:stream}:{}),rejectUnauthorized:false,minVersion:'TLSv1.2'});
   socket.setTimeout(15000,()=>socket.destroy(Error('连接房主超时，请检查联络入口或映射是否在线')));
   socket.once('secureConnect',()=>{
    const cert=socket.getPeerCertificate(),actual=cert.raw&&digest(cert.raw);
    if(!actual||(expected.length===32?!actual.startsWith(expected):actual!==expected)){
     socket.destroy();finish(Error('房主身份校验失败：证书指纹与邀请地址不一致'));return;
    }
    expected=actual;
    if(target?.shortPin){target.fp=actual;delete target.shortPin;}
    socket.setTimeout(0);finish(null,socket);
   });socket.once('error',error=>finish(error));
  };
  if(target?.transport==='tunnel'){const ws=tunnelSocket(target,(error,stream)=>{opening.delete(ws);if(error)finish(error);else begin(stream)});opening.add(ws)}else begin();

 };
 return agent;
}
function requestRemote(target,pathname,{method='GET',body=null,cookie='',timeout=12000}={}){
 // Older hosts return up to 200 chat events in one response. Accept their
 // bounded legacy pages while updated hosts split history into smaller pages.
 const responseLimit=hydratedRoutes.has(pathname.split('?')[0])?16000000:4000000;
 return new Promise((resolve,reject)=>{
  let measured=performance.now();const headers={'Content-Type':'application/json'};
  if(hydratedRoutes.has(pathname.split('?')[0]))headers['Accept-Encoding']='gzip';
  if(cookie)headers.Cookie=cookie;
  const req=https.request({hostname:target.address,port:target.port,path:pathname,method,headers,agent:target.agent,timeout},res=>{
   const compressed=res.headers['content-encoding']==='gzip';
   const stream=compressed?res.pipe(createGunzip()):res;
   const responseHeaders={...res.headers};
   if(compressed){delete responseHeaders['content-encoding'];delete responseHeaders['content-length']}
   const chunks=[];let size=0;
   stream.on('data',data=>{
    size+=data.length;
    if(size>responseLimit){stream.destroy(Error('房主响应过大'));res.destroy();return}
    chunks.push(data);
   });
   res.on('error',error=>{if(compressed)stream.destroy(error);reject(error)});
   stream.on('error',error=>{res.destroy();reject(error)});
   stream.on('end',()=>resolve({status:res.statusCode,latency:Math.max(0,Math.round(performance.now()-measured)),headers:responseHeaders,body:Buffer.concat(chunks)}));
  });
  req.on('socket',()=>{measured=performance.now()});const deadline=setTimeout(()=>req.destroy(Error('房主响应超时')),timeout);req.once('close',()=>clearTimeout(deadline));req.on('timeout',()=>req.destroy(Error('房主响应超时')));req.on('error',reject);if(body)req.write(body);req.end();
 });
}
export function openDB(dataDir,sqlDir,databaseFile=path.join(dataDir,'tongpin.sqlite')){
 mkdirSync(dataDir,{recursive:true});const db=new DatabaseSync(databaseFile);
 db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS _app_migrations(name TEXT PRIMARY KEY)');
 if(db.prepare("SELECT name FROM _app_migrations WHERE name='0000_old_mindworm.sql'").get()&&!db.prepare("SELECT name FROM _app_migrations WHERE name='0001_channel_controls.sql'").get()){const backup=path.join(dataDir,'tongpin-pre-0.3.sqlite');if(!existsSync(backup))db.prepare('VACUUM INTO ?').run(backup)}
 if(db.prepare("SELECT name FROM _app_migrations WHERE name='0000_old_mindworm.sql'").get()&&!db.prepare("SELECT name FROM _app_migrations WHERE name='0002_presence_network.sql'").get()){const backup=path.join(dataDir,'tongpin-pre-0.5.sqlite');if(!existsSync(backup))db.prepare('VACUUM INTO ?').run(backup)}
 if(db.prepare("SELECT name FROM _app_migrations WHERE name='0000_old_mindworm.sql'").get()&&!db.prepare("SELECT name FROM _app_migrations WHERE name='0003_accounts_roles.sql'").get()){const backup=path.join(dataDir,'tongpin-pre-0.6.sqlite');if(!existsSync(backup))db.prepare('VACUUM INTO ?').run(backup)}
 if(db.prepare("SELECT name FROM _app_migrations WHERE name='0000_old_mindworm.sql'").get()&&!db.prepare("SELECT name FROM _app_migrations WHERE name='0004_avatar.sql'").get()){const backup=path.join(dataDir,'tongpin-pre-0.7.sqlite');if(!existsSync(backup))db.prepare('VACUUM INTO ?').run(backup)}
 if(db.prepare("SELECT name FROM _app_migrations WHERE name='0000_old_mindworm.sql'").get()&&!db.prepare("SELECT name FROM _app_migrations WHERE name='0005_identity.sql'").get()){const backup=path.join(dataDir,'tongpin-pre-0.8.sqlite');if(!existsSync(backup))db.prepare('VACUUM INTO ?').run(backup)}
 for(const f of readdirSync(sqlDir).filter(s=>s.endsWith('.sql')).sort()){if(db.prepare('SELECT name FROM _app_migrations WHERE name=?').get(f))continue;db.exec('BEGIN IMMEDIATE');try{db.exec(readFileSync(path.join(sqlDir,f),'utf8'));db.prepare('INSERT INTO _app_migrations(name) VALUES(?)').run(f);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
 const adapter={prepare(sql){const stmt=db.prepare(sql);let p=[];return{bind(...v){p=v;return this},first(){return stmt.get(...p)||null},all(){return{results:stmt.all(...p)}},run(){return stmt.run(...p)}}},batch(items){db.exec('BEGIN IMMEDIATE');try{const r=items.map(s=>s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 return{db,adapter};
}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.wasm':'application/wasm'};
export class DesktopService{
 constructor({root,dataDir,port,listenHost="0.0.0.0",platformRuntime=null,storageLocation=null,pluginRoot=null,vault=null,windowsServerIO=false}){
  this.platformRuntime=platformRuntime;this.pluginRoot=pluginRoot;
  this.windowsServerIO=windowsServerIO;
  this.mediaRooms=windowsServerIO?new Map():null;
  this.activityPreference=new ActivityPreference(dataDir);
  this.audioPreferences=new AudioPreferences(dataDir);this.captureBridge=new CaptureBridge();const audioRoot=Number(process.env.TONGPIN_PARENT_PID)||process.pid;this.musicCapture=new MusicCapture(root,audioRoot,()=>this.playbackPID);this.screenAudioCapture=new MusicCapture(root,audioRoot,()=>this.playbackPID);this.root=root;this.dataDir=dataDir;this.port=port;this.listenHost=listenHost;this.target=null;this.jars=new Map();this.clients=new Set();this.departures=new Map();this.proxyClients=new Set();this.gatewayToken=randomBytes(24).toString('hex');
  this.location=storageLocation||new StorageLocation(dataDir);const {db,adapter}=openDB(this.location.root,path.join(root,'drizzle'),this.location.dbFile);this.db=db;this.adapter=adapter;db.exec('DELETE FROM peers WHERE client_protocol<3');
  try{this.settings=JSON.parse(readFileSync(path.join(dataDir,'network.json'),'utf8'))}catch{this.settings={address:'',externalPort:port||3781}}
  if(!this.settings||typeof this.settings!=='object'||Array.isArray(this.settings))this.settings={address:'',externalPort:3781};
  this.port=port??(validPort(this.settings.port)?Number(this.settings.port):3781);
  this.mediaUDPPorts=new Map();
  this.roomPorts=new LocalRoomPorts(this);
  this.hostWss=new WebSocketServer({noServer:true,maxPayload:2*1024*1024,perMessageDeflate:false});
  this.hostWss.on('connection',(ws,peer)=>this.acceptMedia(ws,peer));
  this.proxyWss=new WebSocketServer({noServer:true,maxPayload:2*1024*1024,perMessageDeflate:false});
  setupAccounts(this);this.remoteRequest=requestRemote;this.gatewayAPI=gatewayAPI;this.vault=vault||new SessionVault(root,dataDir);this.lifecycleClients=new Set();this.remember=false;
  const saved=this.vault.read();if(saved){this.remember=true;this.jars=new Map(Object.entries(saved.jars||{}));this.remoteOwners=saved.remoteOwners||{};if(saved.target)try{this.target=parseInvite(makeInvite(saved.target));this.target.serverHosted=!!saved.target.serverHosted;this.target.mainService=!!saved.target.mainService;this.target.agent=pinnedAgent(this.target.fp,this.target)}catch{this.target=null}}
  this.p2pEntry=new P2PEntry(dataDir);this.mediaTools=new MediaTools();try{this.version=JSON.parse(readFileSync(path.join(root,'app-version.json'),'utf8')).version}catch{this.version='0.11.0'}this.updateLogin=new UpdateLogin(this);const handoff=this.updateLogin.take(this.version);if(handoff)this.restoreLoginSnapshot(handoff);this.updater=new ClientUpdater({root,dataDir,version:this.version,parse:parseInvite,agent:pinnedAgent,getTarget:()=>this.target,onInstall:async data=>{if(!this.onInstallUpdate)throw Error('请使用正式 EXE 执行自动替换');await this.updateLogin.prepare(data.version);try{await this.onInstallUpdate(data)}catch(e){this.updateLogin.clear();throw e}}});

  this.savedChannels=new SavedChannels(this,{parse:parseInvite,encode:makeInviteCode,agent:pinnedAgent});this.files=new ChannelFiles(this,this.location);this.gatewayFiles=gatewayFiles;this.localChannelChat=new LocalChannelChat(dataDir);this.fileSources=new ChannelFileSources(this);this.channelArchives=new ChannelArchives(this,pinnedAgent);this.friends=new Friends(this,pinnedAgent);this.attachmentViewers=new AttachmentViewers(this);this.robots=new Robots(this);this.pluginUpdater=new PluginUpdater(this,pinnedAgent);this.roomMusicPlayer=new RoomMusic(this);this.watchSources=new WatchSources(this);this.watchControls=new WatchControls(this);this.watchMedia=new WatchMedia(()=>localUser(this),{diskCacheDir:path.join(this.dataDir,'watch-cache'),loadedPage:discoverLoadedVideo});this.watchRelay=new WatchRelay(this,pinnedAgent);this.maintenance=new Maintenance(this);
 }

 validateOnlineMain(code){return parseMain(code)}
 setOnlineMain(code){
  if(!code){this.friends.setOnlineSource(null);this.updater.setOnlineSource(null);return}
  const target=this.validateOnlineMain(code);
  this.friends.setOnlineSource(parseDirectory(directoryCode(target)));
  this.updater.setOnlineSource(parseInvite(makeInvite({...target,code:'0000000000'})));
 }
 mainConnectionInfo(){const same=this.friends.source&&this.updater.source&&['address','port','fp'].every(k=>this.friends.source[k]===this.updater.source[k]);return{managed:false,source:same?this.friends.source.address+':'+this.friends.source.port:null,candidate:this.target?.mainService?mainCode(this.target):null}}
 async mainConnect({code}={}){if(this.dedicated)throw Error('请在聊天客户端填写主服务连接码');await this.friends.context();const target=code==='current'&&this.target?.mainService?{...this.target}:parseMain(code);target.agent=pinnedAgent(target.fp,target);try{const r=await this.remoteRequest(target,'/main/info'),v=JSON.parse(r.body);if(r.status!==200||v.protocol!=='tongpin-main-v1'||!v.friends||!v.updates)throw Error('这个入口不是声栖主服务，请检查连接码')}finally{target.agent.destroy()}const update=await this.updater.configure(makeInvite({...target,code:'0000000000'}));const friends=await this.friends.configure({code:directoryCode(target)});return{...this.mainConnectionInfo(),update,friends,notice:friends.error?'更新入口已保存，好友联络暂未就绪：'+friends.error:'已连接主服务，好友联络与版本更新入口均已保存'}}
 p2pEntryInfo(){return this.p2pEntry.value}
 p2pLineForRoom(room){
  const saved=this.db.prepare('SELECT line_id FROM local_p2p_room_lines WHERE room_id=?').get(room)?.line_id;
  return this.p2pEntry.line(saved)??this.p2pEntry.line();
 }
 async selectP2PLine({room,lineId}={}){
  const user=await localUser(this),channel=typeof room==='string'&&this.db.prepare('SELECT owner,network_mode FROM rooms WHERE id=?').get(room);
  if(this.dedicated||!user||channel?.owner!==user.id||channel.network_mode!=='p2p')throw Error('只有本机频道房主可以选择 P2P 线路');
  const line=typeof lineId==='string'&&this.p2pEntry.line(lineId);
  if(!line)throw Error('请先保存并选择一条 P2P 线路');
  await this.prepareP2PLine(line);
  this.db.prepare('INSERT INTO local_p2p_room_lines (room_id,line_id) VALUES (?,?) ON CONFLICT(room_id) DO UPDATE SET line_id=excluded.line_id').run(room,line.id);
  return {lineId:line.id};
 }
 async p2pCheck({lineId,line}={}){
  const selected=line?normalizeP2PLine(line):this.p2pEntry.line(lineId);
  if(!selected)return{ok:false,reason:'missing',stages:[]};
  try{await this.prepareP2PLine(selected)}catch(error){
   return{ok:false,reason:'local',endpoint:selected.address+':'+selected.port,stages:[{name:'本机入口',ok:false,message:error.message}]};
  }
  const result=await probeEndpoint({...selected,fp:this.fp},pinnedAgent);
  return{...result,reason:result.ok?'':'unreachable'};
 }
 p2pEntryConfigure(data){
  if(this.dedicated)throw Error('请在声栖客户端设置自己的 P2P 线路');
  return this.p2pEntry.configure(data);
 }
 async prepareP2PLine({transport,origin}){
  if(this.dedicated||this.closed)throw Error('请在声栖客户端开启本机 P2P 入口');
  await this.startHost();
  if(transport==='tunnel')return{port:(await this.startP2PBridge(this.p2pEntry.value.bridgePort??p2pHTTPPort)).port};
  if(transport!=='tcp')throw Error('请选择有效的线路协议');
  if(origin==='host')return {port:this.port};
  return{port:(await this.startP2PTCP()).address().port};
 }
 async makeP2PIngress(){
  await this.identity();
  const ingress=https.createServer({key:this.key,cert:this.cert,minVersion:'TLSv1.2',handshakeTimeout:10000},(req,res)=>{
   req.p2pIngress=true;
   return this.hostRequest(req,res,this.hostServer,true);
  });
  ingress.headersTimeout=10000;
  ingress.requestTimeout=15000;
  ingress.on('upgrade',(req,socket,head)=>{
   req.p2pIngress=true;
   return this.authorizeSocket(req,socket,head,this.hostServer,ingress);
  });
  return ingress;
 }
 async startP2PTCP(){
  if(this.p2pTcpServer?.listening)return this.p2pTcpServer;
  this.p2pTcpOpening??=(async()=>{
   const ingress=await this.makeP2PIngress(),sockets=new Set();
   ingress.on('connection',socket=>{
    sockets.add(socket);socket.once('close',()=>sockets.delete(socket));
   });
   ingress.p2pSockets=sockets;
   await new Promise((resolve,reject)=>{
    const failed=error=>reject(portError(error,p2pTCPPort));
    ingress.once('error',failed);
    ingress.listen(p2pTCPPort,'127.0.0.1',()=>{ingress.off('error',failed);resolve()});
   });
   this.p2pTcpServer=ingress;
   return ingress;
  })().finally(()=>{this.p2pTcpOpening=null});
  return this.p2pTcpOpening;
 }
 async startP2PBridge(port){
  if(this.dedicated||this.closed)throw Error('当前无法启动 WebSocket 入口');
  if(this.p2pBridge?.port===port)return this.p2pBridge;
  if(this.p2pBridgeOpening){
   await this.p2pBridgeOpening;
   return this.startP2PBridge(port);
  }
  this.p2pBridgeOpening=(async()=>{
   const ingress=await this.makeP2PIngress();
   const next=await openTunnelBridge(port,stream=>ingress.emit('connection',stream));
   if(this.closed){await next.close();throw Error('声栖正在关闭')}
   const previous=this.p2pBridge;
   this.p2pBridge=next;
   await previous?.close();
   return next;
  })();
  try{return await this.p2pBridgeOpening}finally{this.p2pBridgeOpening=null}
 }
 async stopP2PBridge(){
  await this.p2pBridgeOpening?.catch(()=>{});
  const bridge=this.p2pBridge;
  this.p2pBridge=null;
  await bridge?.close();
 }
 async stopP2POrigins(){
  await this.p2pTcpOpening?.catch(()=>{});
  const raw=this.p2pTcpServer;
  this.p2pTcpServer=null;
  await Promise.all([this.stopP2PBridge(),raw&&new Promise(resolve=>{
   raw.close(resolve);
   for(const socket of raw.p2pSockets)socket.destroy();
  })]);
 }
 async restoreP2POrigins(){
  const {entries}=this.p2pEntry.value;
  if(!entries.length||this.dedicated||this.stoppedByUser||this.closed)return;
  if(!this.db.prepare("SELECT 1 FROM rooms WHERE status='active' AND network_mode='p2p' LIMIT 1").get())return;
  await this.startHost();
  if(this.stoppedByUser||this.closed)return;
  const web=entries.find(line=>line.transport==='tunnel');
  const tcp=entries.find(line=>line.origin==='relay');
  await Promise.all([web&&this.prepareP2PLine(web),tcp&&this.prepareP2PLine(tcp)]);
 }
 robotsInspect({package:raw,service}={}){
  const report=inspectPlugin(raw);
  if(service){
   const pkg=robotPackage(raw);
   if(!pkg.value.panel&&!pkg.value.privatePanel)throw Error('插件未声明私密控制台');
   this.robots.musicCenter.managed.packages.check(service,pkg);
   report.warnings.push(service.bytes?'此插件含发布者签名的本机服务，服务以当前系统账号运行，请确认发布者可信。':'插件私密控制台的发布者签名已验证。');
  }
  return report;
 }
 async robotsStageService(req){
  const user=await this.robots.user();
  return this.robots.musicCenter.managed.packages.stage(user.id,req.headers['x-tongpin-service-package'],req);
 }
 async robotsServiceDownload(id,req,res){
  if(!/^[a-z][a-z0-9.-]{2,79}$/.test(id||''))throw Error('插件 ID 无效');
  const user=await this.robots.user(),row=this.db.prepare('SELECT sha256 FROM robot_library WHERE owner=? AND id=?').get(user.id,id);
  return streamExtensionArchive(row&&this.robots.musicCenter.managed.installed(user.id,id,row.sha256),req,res);
 }
 robotsDocs(){const language=this.languagePreference().language,name=language==='zh-CN'?'ROBOT-STANDARD.md':'ROBOT-STANDARD.'+language+'.md';return{text:readFileSync(path.join(this.root,name),'utf8')}}
 async robotsExample({preview=false}={}){await this.robots.user();const text=readFileSync(path.join(this.root,'robot-code-example.tprobot'),'utf8');return preview?{package:text}:this.robots.install({package:text})}
 friendsProfile(data){return this.friends.profile(data)}
 friendsState(data){return this.friends.state(data)}
 friendsChat(data){return this.friends.chat.action(data)}
 friendsCall(data){return this.friends.callAction(data)}
 friendsConfigure(data){return this.friends.configure(data)}
 friendsAction(data){return this.friends.action(data)}
 friendsPresence(data){return this.friends.setPresence(data)}
 friendsRoom(data){return this.friends.roomAction(data)}
 friendsJoin(data){return this.friends.join(data)}
 async watchChooseFile(){
  if(!await localUser(this))throw Error('请先登录');
  return new Promise((resolve,reject)=>execFile(path.join(this.root,'NativeShell.exe'),['--watch-file'],{windowsHide:true,encoding:'utf8',timeout:120000},(error,out)=>{
   if(error){reject(Error('无法打开文件选择器，可直接粘贴本地视频路径'));return}
   try{resolve(JSON.parse(out))}catch{reject(Error('文件选择器未返回有效结果'))}
  }));
 }
 async watchResolve(data){
  const {url,requestID,room,group,session,sourceId,localPath}=data||{};
  if(localPath!==undefined){if(room||session||sourceId)throw Error('本地视频只能由发起人选择');return this.watchMedia.resolveFile({localPath,requestID},async()=>{
   return this.mediaTools.get();
  });}
  if(room&&session&&sourceId){const target=this.target,result=await this.gatewayAPI({method:'GET',url:'/api/watch-source?'+new URLSearchParams({room,session,id:sourceId,...(group!==undefined?{group}:{})})},null),value=JSON.parse(result.body);if(result.status!==200)throw Error(value.error||'共享视频源暂时不可用');if(this.target!==target)throw Error('频道已切换，请重新打开一起看');const shared=sharedVideo(value.source);if(videoURL(url)!==shared.source)throw Error('共享视频与频道状态不一致');if(shared.kind==='relay'){const publication=this.watchRelay.publishers.get(sourceId),own=publication&&this.watchMedia.sessions.get(publication.ticket),user=await localUser(this);if(publication?.room===room&&publication.endpoint.target===this.target&&publication.ws.readyState===1&&own?.user===user?.id&&own.source===shared.source&&own.local.split('/').pop()===shared.root){const lease=this.watchMedia.retain(publication.ticket);return{ticket:publication.ticket,lease,local:own.local,kind:own.kind,title:own.result?.title,source:own.source}}const relay=await this.watchRelay.receiver({room,session,id:sourceId});try{return await this.watchMedia.resolve({url,requestID,shared:{...shared,kind:shared.mediaKind,url:'https://watch-relay.invalid/'+shared.root},relay})}catch(e){relay.close();throw e}}return this.watchMedia.resolve({url,requestID,shared})}
  const short=bilibiliShortURL(url);
  if(short&&!room&&!session&&!sourceId){
   if(!await localUser(this))throw Error('请先登录');
   try{
    const response=await robotFetch(short,{allowHost:host=>host===bilibiliShortHost||bilibiliPageHosts.includes(host),signal:AbortSignal.timeout(10000)});
    try{
     const video=bilibiliVideo(response.robotURL);
     if(!video)throw Error(bilibiliEmbedError);
     return{provider:'bilibili',source:video.url};
    }finally{response.destroy()}
   }catch{throw Error(bilibiliEmbedError)}
  }
  return this.watchMedia.resolve({url,requestID});
 }
 async watchRequests(data){const response=await this.gatewayAPI({method:'POST',url:'/api/watch-control'},Buffer.from(JSON.stringify(data||{}))),value=JSON.parse(response.body);if(response.status!==200)throw Error(value.error||'播放申请失败');return value}
 async watchShare({ticket,room,group}={}){
  const user=await localUser(this),entry=this.watchMedia.sessions.get(ticket);if(!user||entry?.user!==user.id)throw Error('视频解析会话已失效');
  const target=this.target,response=await this.gatewayAPI({method:'GET',url:'/api/config'},null),config=JSON.parse(response.body);
  if(config.watchRelay===1){
   const source=sharedVideo({kind:'relay',source:entry.source,root:entry.local.split('/').pop(),mediaKind:entry.kind,title:entry.result?.title});
   const result=await this.gatewayAPI({method:'POST',url:'/api/watch-source'},Buffer.from(JSON.stringify({room,group,source})));const value=JSON.parse(result.body);if(result.status!==200)throw Error(value.error||'共享视频创建失败');if(this.target!==target)throw Error('频道已切换，请重新解析');await this.watchRelay.publish({ticket,room,group:value.group??group,id:value.id});return value;
  }
  if(!entry.shareable)throw Error('请升级频道主机以共享本地视频');
  if(config.watchSourceShare!==1)throw Error('请升级频道主机以使用共享视频');
  const result=await this.gatewayAPI({method:'POST',url:'/api/watch-source'},Buffer.from(JSON.stringify({room,group,source:sharedVideo(entry.shareable)})));if(this.target!==target)throw Error('频道已切换，请重新打开一起看');const value=JSON.parse(result.body);if(result.status!==200)throw Error(value.error||'视频来源共享失败');return value;
 }

 watchRelease(data){return this.watchMedia.release(data)}
 roomMusic(data){return this.roomMusicPlayer.gateway(data)}
 robotsSettings(data){return this.robots.privateSettings.rpc(data)}
 robotsDebug(data){return this.robots.diagnostics.gateway(data||{})}
 robotsPolicy(data){return this.robots.policy.gateway(data||{})}
 robotsPanel(data){return this.robots.panel(data||{})}
 robotsList(data){return this.robots.list(data||{})}
 robotsReload(data){return this.robots.reload(data)}
 robotsInstall(data){return this.robots.install(data)}
 robotUpdates(data){return this.pluginUpdater.action(data)}
 robotsRemove(data){return this.robots.remove(data)}
 robotsAttach(data){return this.robots.attach(data)}
 robotsDetach(data){return this.robots.detach(data)}
 robotsExport(data){return this.robots.export(data)}
 async robotsFolder(){const user=await this.robots.user(),folder=this.robots.folder(user.id);mkdirSync(folder,{recursive:true});return new Promise((resolve,reject)=>execFile(path.join(this.root,'NativeShell.exe'),['--open-folder',folder],{windowsHide:true,encoding:'utf8',timeout:8000},(error,out,stderr)=>{if(error){reject(Error((stderr||'无法打开插件文件夹，请复制下方保存位置到资源管理器').trim()));return}try{const value=JSON.parse(out.replace(/^\uFEFF/,''));if(!value.ok||path.relative(folder,path.resolve(value.path))!=='')throw Error();resolve(value)}catch{reject(Error('文件夹打开请求失败，请复制下方保存位置到资源管理器'))}}))}
 localRooms(data){return localRooms.call(this,data||{})}
 async localChannelStatus(restoreP2P=false,mappedPort){
  if(!mappedPort&&!this.hostServer&&restoreP2P&&!this.closed&&!this.stoppedByUser){
   try{
    if(this.starting)await this.starting;
    else if(Date.now()-(this.lastP2PHostAttempt||0)>15000){
     this.lastP2PHostAttempt=Date.now();await this.startHost();
    }
   }catch{return {state:'offline',message:'本机房主服务启动失败，请检查监听端口'}}
  }
  const current=()=>mappedPort?this.roomPorts.listeners.get(mappedPort):this.hostServer;
  const server=current(),address=server?.address();
  if(!address?.port)return {state:'offline'};
  const target={address:'127.0.0.1',port:address.port,agent:pinnedAgent(this.fp)};
  try{
   const response=await requestRemote(target,'/health',{timeout:1500});
   if(server===current()&&response.status===200&&JSON.parse(response.body).protocol==='tongpin-host-v2')return {state:'online',latency:response.latency};
  }catch{}finally{target.agent.destroy()}
  return {state:'offline'};
 }
 localP2PStatus(host){return host?.state==='online'&&!this.p2pEntry.entry()?{...host,state:'local_online',message:'当前只开放同网邀请'}:host}
 savedList(data){return this.savedChannels.list(data||{})}
 savedSave(data){return this.savedChannels.save(data)}
 savedUpdate(data){return this.savedChannels.update(data)}
 savedRemove(data){return this.savedChannels.remove(data)}
 savedConnect(data){return this.savedChannels.connect(data)}
 savedMembership(data){return this.savedChannels.manageMembership(data)}
 get inbox(){return this.desktopInbox??=new DesktopInbox(this.db)}
 async desktopNotices({read,clear,remove,removeAction,readAction}={}){
  const user=await localUser(this);
  if(!user)return {items:[],unread:0};
  if(remove!==undefined||removeAction!==undefined||readAction!==undefined){
   const id=remove??removeAction??readAction;
   if(typeof id!=='string'||!id.length||id.length>300||(removeAction!==undefined||readAction!==undefined)&&id.startsWith('notice:'))
    throw Object.assign(Error('收件箱操作无效'),{status:400});
   if(readAction!==undefined)this.inbox.readAction(user.id,id);
   else this.inbox.remove(user.id,id,removeAction!==undefined);
  }else if(Array.isArray(clear)){
   if(clear.length>1024||clear.some(id=>typeof id!=='string'||!id.length||id.length>300||id.startsWith('notice:')))
    throw Object.assign(Error('收件箱清空请求无效'),{status:400});
   this.inbox.clear(user.id,clear);
  }else if(read)this.inbox.read(user.id,read);
  return this.inbox.list(user.id);
 }
 desktopSkin(options){return companionSkin(this.dataDir,options)}
 desktopCaption(options){
  const file=path.join(this.dataDir,'desktop-caption.json');
  if(options!==undefined&&options!==null){
   if(!Array.isArray(options.left)||!Array.isArray(options.right))throw Object.assign(Error('标题栏布局无效'),{status:400});
   const layout=normalizeCaption(options);
   writeFileSync(file+'.tmp',JSON.stringify(layout),{mode:0o600});
   renameSync(file+'.tmp',file);
   this.captionFeeds?.retain(layout);
   return layout;
  }
  try{return normalizeCaption(JSON.parse(readFileSync(file,'utf8')))}catch{return normalizeCaption()}
 }
 async desktopCaptionFeed(id){
  if(this.dedicated||typeof id!=='string'||id.length>43)throw Object.assign(Error('标题栏插件不可用'),{status:404});
  const layout=this.desktopCaption();
  const widget=layout.widgets.find(item=>item.id===id&&item.kind==='feed');
  if(!widget||!layout.left.includes(id)&&!layout.right.includes(id))
   throw Object.assign(Error('请先把插件添加到标题栏并保存'),{status:404});
  this.captionFeeds??=new CaptionFeeds();
  return this.captionFeeds.read(widget);
 }
 localWeatherService(){
  if(this.dedicated)throw Object.assign(Error('天气仅用于桌面客户端'),{status:404});
  this.weather??=new LocalWeather(this.dataDir,{version:this.version,cities:path.join(this.root,'weather-cities.tsv'),systemLocation:()=>new Promise(resolve=>{
   if(process.platform!=='win32'){resolve(null);return}
   execFile(path.join(this.root,'NativeShell.exe'),['--weather-location'],{windowsHide:true,timeout:3500,maxBuffer:2048},(error,value)=>{
    try{resolve(error?null:JSON.parse(value))}catch{resolve(null)}
   });
  })});
  return this.weather;
 }
 localWeather(options){return this.localWeatherService().action(options)}
 async localHolidays(options){
  const location=await this.localWeatherService().calendarLocation();
  if(!location)return {country:'',available:false,days:{}};
  this.holidayCalendar??=import(pathToFileURL(path.join(this.root,'calendar.cjs')).href).then(module=>module.default.localHolidays).catch(error=>{
   this.holidayCalendar=null;throw error;
  });
  return (await this.holidayCalendar)(location,options);
 }
 desktopActivity(options){
  const result=this.activityPreference.change(options);
  if(result.changed)this.friends.activityChanged();
  return {enabled:result.enabled,status:result.status};
 }
 async securityInfo(){return{serverFingerprint:this.target?.fp||await this.identity(),localFingerprint:await this.identity(),pinned:true,mediaProtocol:this.target?this.target.mediaProtocol||0:3,transport:'TLS 1.2+ / WebRTC DTLS-SRTP',endToEndRelay:false}}
 async identity(){
  if(this.fp)return this.fp;
  this.identityStarting||=(async()=>{
   const keyPath=path.join(this.dataDir,'host-key.pem'),certPath=path.join(this.dataDir,'host-cert.pem');
   if(!existsSync(keyPath)||!existsSync(certPath)){
    const cert=await selfsigned.generate([{name:'commonName',value:'Sound Roost personal host'}],{keySize:2048,algorithm:'sha256',notAfterDate:new Date(Date.now()+10*365*86400000)});
    writeFileSync(keyPath,cert.private,{mode:0o600});writeFileSync(certPath,cert.cert,{mode:0o600});
   }
   this.key=readFileSync(keyPath);this.cert=readFileSync(certPath);this.fp=digest(new X509Certificate(this.cert).raw);return this.fp;
  })().finally(()=>{this.identityStarting=null});
  return this.identityStarting;
 }
 localAddresses(){return Object.values(networkInterfaces()).flat().filter(n=>n&&n.family==='IPv4'&&!n.internal).map(n=>n.address).sort((a,b)=>(a===this.primaryLAN?-1:0)-(b===this.primaryLAN?-1:0))}
 info(){return{version:this.version||'0.15.0',storage:this.location.info(),files:true,camera:true,nativeWindow:!!process.env.TONGPIN_NATIVE_WINDOW,closeAction:this.windowBehavior().action,remember:this.remember,serverHosted:!!(this.target?.serverHosted||this.dedicated),desktop:true,mode:this.target?'guest':'host',running:!!this.hostServer||this.roomPorts.listeners.size>0,port:this.port,externalPort:this.settings.externalPort||this.port,address:this.settings.address||'',lan:this.localAddresses(),primaryLAN:this.primaryLAN||this.localAddresses()[0]||'',fingerprint:this.fp||'',remoteAddress:this.target?this.target.address+':'+this.target.port:null,publicReachable:false,transport:'host-wss'}}
 restoreLoginSnapshot(value){this.remember=!!value.remember;this.jars=new Map(Object.entries(value.jars||{}));this.remoteOwners=value.remoteOwners||{};this.target?.agent.destroy();this.target=null;if(value.target)try{this.target=parseInvite(makeInvite(value.target));this.target.serverHosted=!!value.target.serverHosted;this.target.mainService=!!value.target.mainService;this.target.agent=pinnedAgent(this.target.fp,this.target)}catch{}}
 rememberLogin({enabled}={}){
  this.remember=!!enabled;
  try{
   if(this.remember)this.saveLogin(true);
   else{this.vault.clear();this.savedLoginRevision=null}
  }catch(error){this.remember=false;throw error}
  return this.info();
 }
 saveLogin(force=false){
  if(!this.remember)return;
  const target=this.target?{address:this.target.address,port:this.target.port,fp:this.target.fp,code:this.target.code,transport:this.target.transport,serverHosted:!!this.target.serverHosted,mainService:!!this.target.mainService}:null;
  const snapshot={jars:Object.fromEntries(this.jars),target,remoteOwners:this.remoteOwners};
  const revision=digest(JSON.stringify(snapshot));
  if(!force&&revision===this.savedLoginRevision&&!this.vault.readError)return;
  this.vault.save(snapshot);
  this.savedLoginRevision=revision;
 }
 configure({address=this.settings.address||'',externalPort=this.info().externalPort}={}){
  if(this.networkChange)throw Error('端口正在切换，请稍后再保存地址');
  address=String(address).trim().replace(/^https?:\/\//,'').replace(/\/$/,'');
  if(address.length>253||/[\s\/@?#\\]/.test(address))throw Error('请只输入公网 IP、IPv6 或域名，不要输入路径');
  if(!Number.isInteger(Number(externalPort))||Number(externalPort)<1||Number(externalPort)>65535)throw Error('端口应在 1–65535 之间');
  const next={...this.settings,address,port:this.port,externalPort:Number(externalPort)};this.saveNetworkSettings(next);this.settings=next;return this.info();
 }
 async detectPublicIP(){const result=await new Promise((resolve,reject)=>{const r=https.get('https://api.ipify.org?format=json',{timeout:6000},res=>{let text='';res.on('data',b=>{text+=b;if(text.length>2000)r.destroy(Error('地址查询返回异常'))});res.on('end',()=>{try{const ip=JSON.parse(text).ip;if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))throw Error();resolve(ip)}catch{reject(Error('未获取到公网 IPv4，请手动输入路由器的公网地址'))}})});r.on('timeout',()=>r.destroy(Error('查询超时，请手动输入公网地址')));r.on('error',reject)});return{address:result,verified:false}}
 saveNetworkSettings(settings){
  const destination=path.join(this.dataDir,'network.json'),temporary=destination+'.'+randomBytes(6).toString('hex')+'.tmp';
  try{writeFileSync(temporary,JSON.stringify(settings));renameSync(temporary,destination)}catch(error){try{unlinkSync(temporary)}catch{}throw Error('网络设置无法保存，原有设置保持不变：'+error.message)}
 }
 async acquireMediaUDP(port){
  let entry=this.mediaUDPPorts.get(port);
  if(!entry){
   entry={users:0,pending:listenMediaUDP(this.listenHost,port,{windowsServerIO:this.windowsServerIO})};
   this.mediaUDPPorts.set(port,entry);
  }
  entry.users++;
  let media,released=false;
  const release=()=>{
   if(released)return;
   released=true;
   if(--entry.users!==0)return;
   this.mediaUDPPorts.delete(port);
   media?.close();
  };
  try{media=await entry.pending;return {media,release}}
  catch(error){release();throw error}
 }
 async listenHostServer(port){
  await this.identity();const server=https.createServer({key:this.key,cert:this.cert,minVersion:'TLSv1.2'},(req,res)=>this.hostRequest(req,res,server));
  server.on('upgrade',(req,socket,head)=>this.authorizeSocket(req,socket,head,server));server.requestTimeout=0;server.headersTimeout=10000;
  await new Promise((resolve,reject)=>{server.once('error',e=>reject(portError(e,port)));server.listen(port,this.listenHost,resolve)});
  return server;
 }
 async retireHostServer(server){
  if(!server)return;server.releaseVoiceUDP?.();for(const ws of this.clients)if(ws.peer.listener===server)ws.terminate();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
 async changePorts({port,externalPort,address}={}){
  if(this.target)throw Error('请先回到“我的电脑开房”，才能修改本机端口；朋友的端口由房主设置');
  if(address!==undefined&&(typeof address!=='string'||address.length>253||/[\s\/@?#\\]/.test(address)))throw Error('映射域名格式不正确');
  if(!validPort(port)||!validPort(externalPort))throw Error('软件端口和外部端口都需要是 1–65535 的整数');this.mainService?.validateChannel({port});
  if(this.networkChange)throw Error('端口正在切换，请稍后再试');
  port=Number(port);externalPort=Number(externalPort);
  const operation=async()=>{
   if(this.starting)await this.starting;
   const oldServer=this.hostServer,previousPort=this.port;let replacement;
   try{
    if(port!==previousPort){
     if(oldServer||this.roomPorts.listeners.has(port))replacement=await this.roomPorts.listenDefault(port);
     else await new Promise((resolve,reject)=>{const probe=net.createServer(socket=>socket.destroy());probe.once('error',e=>reject(portError(e,port)));probe.listen(port,this.listenHost,()=>probe.close(resolve))});
    }
    const next={...this.settings,port,externalPort,...(address!==undefined?{address}:{})};this.saveNetworkSettings(next);
    this.settings=next;this.port=port;
    if(replacement){this.hostServer=replacement;if(oldServer){this.roomPorts.releaseDefault(oldServer);await this.roomPorts.release(previousPort)}}
    return {...this.info(),portChanged:port!==previousPort,restarted:!!replacement};
   }catch(error){if(replacement&&this.hostServer!==replacement){this.roomPorts.releaseDefault(replacement);await this.roomPorts.release(port)}throw error}
  };
  const pending=this.roomPorts.run(operation);
  this.networkChange=pending;try{return await pending}finally{this.networkChange=null}
 }
 async startHost(restore=false){
  if(this.closed)throw Error('声栖正在关闭');
  if(this.networkChange)await this.networkChange;this.stoppedByUser=false;
  if(restore){
   await this.roomPorts.restore();
   const legacy=this.db.prepare("SELECT 1 FROM rooms r WHERE r.status='active' AND NOT EXISTS (SELECT 1 FROM local_channel_ports p WHERE p.room_id=r.id) LIMIT 1").get();
   if(this.roomPorts.listeners.size&&!this.hostServer&&!legacy)return this.info();
  }
  if(this.hostServer)return this.info();if(this.starting)return this.starting;
  this.starting=this.roomPorts.run(async()=>{const server=await this.roomPorts.listenDefault(this.port);this.port=server.address().port;this.hostServer=server;return this.info()});
  try{return await this.starting}finally{this.starting=null}
 }
 async stopHost(){
  if(this.networkChange)try{await this.networkChange}catch{}if(this.starting)try{await this.starting}catch{}
  this.stoppedByUser=true;await this.stopP2POrigins();await this.roomPorts.stop();return this.info();
 }
 async ensureRoomHost(room){
  if(!this.roomPorts.config(room))return this.startHost();
  await this.roomPorts.run(async()=>{
   const mapping=this.roomPorts.config(room);
   if(!mapping||!this.db.prepare("SELECT 1 FROM rooms WHERE id=? AND status='active'").get(room))throw Error('请先重新启用这个频道');
   await this.roomPorts.listenMapping(mapping);this.stoppedByUser=false;
  });
  return this.info();
 }
 async getInvite(code,scope='public',selectedAddress,localOnly=false,lineId){
  if(this.closed)throw Error('声栖正在关闭');
  if(!/^(?:[A-F0-9]{10}|[A-F0-9]{32})$/i.test(code))throw Error('房间邀请码无效');if(this.target&&!localOnly){
   const response=await requestRemote(this.target,'/api/rooms/invite?'+new URLSearchParams({code:code.toUpperCase(),scope,...(selectedAddress?{address:selectedAddress}:{})}),{cookie:this.cookie()});const data=JSON.parse(response.body);if(response.status!==200)throw Error(data.error||'无法获取频道码');
   if(data.invite.fp!==this.target.fp)throw Error('服务器身份与当前连接不一致');return{...inviteLinks(data.invite,scope==='lan'?'L':data.invite.transport==='tunnel'?'P':'S'),...this.info()};
  }
  const room=this.db.prepare('SELECT * FROM rooms WHERE code=?').get(code.toUpperCase());if(!room)throw Error('频道已被删除');if(room.status!=='active')throw Error('请先重新启用这个频道');if(room.network_mode==='lan'&&scope!=='lan')throw Error('这是局域网频道，请复制局域网邀请');
  const mapping=this.roomPorts.config(room.id);
  if(mapping){
   await this.ensureRoomHost(room.id);
   const entry=this.roomPorts.entry(room,scope,selectedAddress);
   return {...this.info(),...inviteLinks(entry,scope==='lan'?'L':'S'),hostMapping:mapping};
  }
  await this.startHost();
  if(scope==='lan'&&selectedAddress&&!this.localAddresses().concat('127.0.0.1').includes(selectedAddress))throw Error('请选择当前服务器网卡上的地址');
  if(room.network_mode==='p2p'&&scope!=='lan'){
   const line=lineId?this.p2pEntry.line(lineId):this.p2pLineForRoom(room.id);
   if(!line)throw Error(lineId?'这条 P2P 线路已被删除，请重新选择':'请先在「P2P 线路设置」配置公网入口，或复制同网邀请');
   await this.prepareP2PLine(line);
   const entry={...this.p2pEntry.entry(line.id),fp:this.fp,code};
   return{...inviteLinks(entry,'P'),...this.info()};
  }
  const shared=scope!=='lan'?this.publicEntry?.():null;const address=scope==='lan'?(selectedAddress||this.localAddresses()[0]||'127.0.0.1'):(shared?.address||this.settings.address);
  if(!address)throw Error('先填写公网 IP 或域名；同一网络的朋友可以使用局域网邀请');
  const entry={address,port:scope==='lan'?this.port:(shared?.port||this.info().externalPort),fp:this.fp,code};return{...inviteLinks(entry,scope==='lan'?'L':'S'),...this.info()};
 }
 async connect(value,{reuseCurrent=false,prepareSaved=false}={}){
  const target=parseInvite(value),current=this.target;
  const accountCookie=this.jars.get('local');
  const account=localUser(this);
  const currentAccount=async()=>{
   const user=await account;
   return this.jars.get('local')===accountCookie?user:localUser(this);
  };
  if(reuseCurrent&&current&&target.transport!=='tunnel'&&['address','port','fp','code','transport'].every(key=>target[key]===current[key])){
   const user=await currentAccount();
   if(user&&this.target===current)await ensureRemote(this,user);
   if(this.target!==current)throw Object.assign(Error('频道连接已切换'),{status:409,code:'CHANNEL_SWITCHED'});
   return {...this.info(),code:current.code};
  }
  const epoch=this.connectionEpoch=(this.connectionEpoch||0)+1;
  const verify=()=>{if(this.connectionEpoch!==epoch){target.agent.destroy();throw Object.assign(Error('频道连接已切换'),{status:409,code:'CHANNEL_SWITCHED'})}};
  this.lastAttempt=target;target.agent=pinnedAgent(target.fp,target);
  const checks=target.shortPin?Promise.resolve(null):account.then(user=>{
   if(this.connectionEpoch!==epoch||this.jars.get('local')!==accountCookie)return null;
   return {session:checkKnownRemoteSession(this,target,user),entry:prepareSaved===true?this.savedChannels.prepareEntry(target,user):null};
  },()=>null);
  void checks.catch(()=>{});
  try{
   const [health,fp]=await Promise.all([this.remoteRequest(target,'/health'),this.identity()]);
   const details=JSON.parse(health.body);
   if(health.status!==200||details.protocol!=='tongpin-host-v2')throw Error('这个地址不是声栖服务器');
   target.serverHosted=!!details.serverHosted;target.mainService=!!details.mainService;target.mediaProtocol=Number(details.mediaProtocol)||0;
   if(target.fp===fp){
    target.agent.destroy();verify();this.local();
    return {...this.info(),code:target.code};
   }
  }catch(e){
   target.agent.destroy();
   if(e.code==='CHANNEL_SWITCHED')throw e;
   throw Object.assign(Error('无法连接 '+target.address+':'+target.port+'：'+connectionError(e),{cause:e}),{code:e.code});
  }
  let user,checked;
  try{
   user=await currentAccount();
   checked=await checks;
   if(this.jars.get('local')!==accountCookie)checked=null;
  }catch(error){target.agent.destroy();throw error}
  verify();
  this.disconnectProxies();this.retireTarget(this.target);this.target=target;this.remoteAuth=this.remoteAuth?.fp===target.fp?this.remoteAuth:null;
  if(user)await ensureRemote(this,user,false,checked?.session);
  verify();this.saveLogin();
  this.savedChannels.learn(target,user);
  const entry=checked?.entry&&await checked.entry.result;
  verify();
  const prepared=entry&&this.jars.get('local')===accountCookie&&this.jars.get(target.fp)===checked.entry.cookie&&
   this.remoteAuth?.local===user?.id&&this.remoteAuth?.fp===target.fp?entry:undefined;
  return {...this.info(),code:target.code,...(prepared?{prepared}:{})};
 }
 local(){this.connectionEpoch=(this.connectionEpoch||0)+1;this.lastAttempt=null;this.disconnectProxies();this.retireTarget(this.target);this.target=null;this.remoteAuth=null;this.saveLogin();return this.info()}
 leaveWhileSwitching(target,account,raw){
  const presence=this.channelPresence;
  if(!presence||presence.target!==target||presence.local!==account)return false;
  let body;try{body=JSON.parse(raw)}catch{return false}
  if(body?.switching!==true||body.room!==presence.room||body.peer!==presence.peer)return false;
  const cookie=this.jars.get(target.fp);
  if(!cookie)return false;
  this.channelPresence=null;
  const departure=this.remoteRequest(target,'/api/room/leave',{
   method:'POST',cookie,timeout:3500,body:Buffer.from(JSON.stringify({room:body.room,peer:body.peer})),
  }).catch(()=>{});
  target.departure=departure;
  void departure.then(()=>{if(target.departure===departure)delete target.departure});
  return true;
 }
 retireTarget(target){
  if(!target)return;
  if(target.departure)void target.departure.then(()=>target.agent.destroy());
  else target.agent.destroy();
 }
 disconnectProxies(){for(const ws of this.proxyClients)ws.close(1001,'已切换频道地址');this.proxyClients.clear()}
 cookie(){return this.jars.get(this.target?this.target.fp:'local')||''}
 async core(method,pathname,raw,cookie,ip='127.0.0.1',external=false,{listener,hostMapping,p2pLineId}={}){
  if(external&&!this.dedicated&&method==='POST'&&pathname.split('?')[0]==='/api/rooms')return Response.json({error:'请在自己的声栖客户端选择“在本机开房”来创建频道'},{status:403});
  if(method==='POST'&&pathname==='/api/watch-control'){try{return Response.json(await this.watchControls.action(JSON.parse(raw||'{}'),cookie,external,ip))}catch(e){return Response.json({error:e.message},{status:e.status||400})}}
  if(pathname.split('?')[0]==='/api/watch-source')return this.watchSources.action(method,pathname,raw,cookie,external,ip);
  if(method==='POST'&&pathname==='/api/room/watch'){const body=JSON.parse(raw||'{}');this.watchSources.validate(body,cookie,external,ip);this.watchControls.guard(body,cookie,external,ip)}
  await this.identity();const headers={'Content-Type':'application/json','Cookie':cookie,'cf-connecting-ip':ip};
  const origin='https://tongpin.local';headers.Origin=origin;
  const req=new Request(origin+pathname,{method,headers,...(method!=='GET'&&method!=='HEAD'?{body:raw||'{}'}:{})});
  let staged=null,deleteID;if(method==='POST'&&pathname==='/api/room/delete'){try{const user=this.files.user(cookie);deleteID=JSON.parse(raw).room;if(this.db.prepare('SELECT id FROM rooms WHERE id=? AND owner=?').get(deleteID,user.id))staged=this.files.stageDelete(deleteID)}catch(error){if(deleteID)throw error}}
   // Authentication and each video fragment use this path. Enumerating Windows
   // adapters and reading window preferences for every request blocks media and
   // heartbeat callbacks. Only an actual LAN invitation needs fresh addresses.
   const service=this;
   let response;try{response=await handle(req,this.adapter,{watchSourceShare:true,requireMediaProtocol:3,groupMove:true,roomStorage:(room,options,details)=>options===undefined?this.files.retentionStatus(room,details):this.files.setRetention(room,options),allowFileHostSettings:!external,publishImageDraft:args=>this.files.publishImageDraft(args),channelMentionAll:true,moveRobot:data=>service.robots.relocate(data),identityBlocked:this.identityBlocked,localNetwork:!external||this.isLocalNetwork(ip),serverHosted:!!this.dedicated,hostMapping,p2pLineId,wrongRoomEndpoint:listener?room=>service.roomPorts.wrongListener(room,listener):undefined,roomInvite:(room,scope,address)=>service.roomPorts.entry(room,scope,address),invite:this.publicEntry?.()||{address:this.settings.address,port:this.settings.externalPort||this.port,fp:this.fp},get inviteLAN(){return{addresses:service.localAddresses().concat('127.0.0.1'),port:service.port}},p2pInvite:room=>{const line=service.p2pLineForRoom(room.id);return line&&service.p2pEntry.entry(line.id)}});}catch(error){this.files.restoreDelete(staged);throw error}if(staged){if(response.ok)this.files.finishDelete(deleteID,staged);else this.files.restoreDelete(staged)}
  const route=pathname.split('?')[0];
  let value;
  if(response.ok&&hydratedRoutes.has(route))value=await response.json();
  else if(response.ok&&method==='POST'&&['/api/room/watch','/api/room/recall','/api/room/history/clear','/api/rooms','/api/room/message','/api/room/kick','/api/room/remove-member','/api/room/membership/leave','/api/room/move-member'].includes(route))value=await response.clone().json();
  if(value){
   if(method==='POST'&&route==='/api/room/watch')this.watchSources.retain(JSON.parse(raw).room,value.group||'',value.watch?.sourceId);
   if(method==='POST'&&route==='/api/room/recall')await this.files.afterMessageRecall(value);
   if(method==='POST'&&route==='/api/room/history/clear'){const archived=await this.files.afterHistoryClear(value);response=Response.json({...value,archivePending:!archived},{status:response.status,headers:response.headers})}
   if(method==='POST'&&route==='/api/rooms'&&value.room){
    const {fileLocalPath,archiveCode}=JSON.parse(raw||'{}');
    try{
     this.files.ensure(value.room.id);
     if(!external&&(fileLocalPath||archiveCode))this.files.setRetention(value.room.id,{fileLocalPath,archiveCode});
    }catch(error){
     await this.core('POST','/api/room/delete',JSON.stringify({room:value.room.id}),cookie).catch(()=>{});
     return Response.json({error:error.message||'无法配置频道文件保存位置'},{status:error.status||400});
    }
   }
   if(method==='POST'&&route==='/api/room/message')this.files.scheduleFlush(JSON.parse(raw).room);
   if(hydratedRoutes.has(route))response=Response.json(this.files.hydrate(value,cookie),{status:response.status,headers:response.headers});
  }
  if(response.ok&&method==='POST'&&['/api/room/pause','/api/room/delete'].includes(pathname)){let id;try{id=JSON.parse(raw).room}catch{}for(const ws of this.clients)if(ws.peer.room_id===id)ws.close(1001,'频道已停止或删除')}
  if(route==='/api/config'&&response.ok){
   const search=new URL(req.url).searchParams;
   const roomId=search.get('room')||this.db.prepare('SELECT id FROM rooms WHERE code=?').get(search.get('code')||'')?.id;
   const mapped=this.roomPorts.config(roomId);
   const nativeListener=listener||(mapped?this.roomPorts.listeners.get(mapped.port):this.hostServer);
    const voiceUDP=!!(this.dedicated?this.channelListeners?.currentVoiceUDP()?.online:this.roomPorts.voiceUDP(nativeListener,mapped||this.roomPorts.mappingForListener(listener))?.online);
   return Response.json({transport:'host-wss',watchSourceShare:1,watchRelay:1,watchControl:1,channelGroups:1,groupMove:1,imageDrafts:1,channelMentionAll:1,iceServers:[],hasTurn:false,maxPeers:0,serverHosted:!!this.dedicated,voiceUDP,p2p:true,lan:this.localAddresses(),port:nativeListener?.address()?.port||this.port,camera:true,files:true,secureControls:true,messageRecall:true,historyClear:true,announcements:true,roomCapacityEdit:true,mediaProtocol:3});
  }
  if(response.ok&&method==='POST'){
   if(route==='/api/room/move-member'&&value?.pending){
    const {target,room}=JSON.parse(raw);
    const socket=this.mediaPeers?.get(target)?.main;
    if(socket?.readyState===1&&socket.peer.room_id===room&&socket.bufferedAmount<16000){
     const move=await pendingMove(this.adapter,target,Date.now());
     if(move&&socket.readyState===1)socket.send(JSON.stringify({type:'group-move',move}));
    }
   }
   if(pruneMediaRoutes.has(route)){
    const valid=this.db.prepare('SELECT 1 FROM peers WHERE id=? AND user_id=? AND room_id=?');
    const kicked=route==='/api/room/kick'||route==='/api/room/remove-member';
    const affected=value?.removed?JSON.parse(raw).room:null;
    if(affected&&this.permissionPolicy)this.db.prepare('DELETE FROM server_member_permissions WHERE room_id=? AND user_id=? AND NOT EXISTS(SELECT 1 FROM members WHERE room_id=? AND user_id=?)').run(affected,value.removed,affected,value.removed);
    for(const ws of this.clients){
     if(ws.readyState!==1)continue;
     if(affected===ws.peer.room_id&&value.removed===ws.peer.user_id){
      ws.close(kicked?4003:4004,kicked?'你已被管理员移出频道':'你已退出此频道');
     }else if(!valid.get(ws.peer.id,ws.peer.user_id,ws.peer.room_id))ws.close(4004,'在线身份已更新，正在恢复连接');
    }
   }
   const accessChanged=route==='/api/room/role'||route==='/api/room/groups'&&['permissions','access'].includes(JSON.parse(raw||'{}').action);
   if(accessChanged)this.pruneRestrictedVoice(JSON.parse(raw).room);
   if(presenceRoutes.has(route)||accessChanged)this.broadcastPresence();
   if(['/api/room/update','/api/room/moderate'].includes(pathname)){const roomID=JSON.parse(raw).room,event=this.db.prepare("SELECT e.*,u.name FROM events e JOIN users u ON u.id=e.user_id WHERE room_id=? AND type=? ORDER BY id DESC LIMIT 1").get(roomID,pathname.endsWith('/update')?'room-update':'media-policy');if(event)for(const ws of this.clients)if(ws.readyState===1&&ws.peer.room_id===roomID)ws.send(JSON.stringify({type:'event',event:{...event,data:JSON.parse(event.data)}}))}
   if(pathname==='/api/room/message'){
    const id=value.id;
    const event=this.db.prepare("SELECT e.*,u.name,u.avatar FROM events e JOIN users u ON u.id=e.user_id WHERE e.id=? AND e.type='message'").get(id);
    if(event)this.files.emit(event.room_id,{...event,data:JSON.parse(event.data)});
   }
   if(pathname==='/api/room/watch'){
    const {room}=JSON.parse(raw),{watch,group}=value;
    for(const ws of this.clients)if(ws.peer.room_id===room&&ws.peer.voice_group===group&&ws.readyState===1)ws.send(JSON.stringify({type:'watch',watch}));
   }
  }
  return response;
 }
 pruneRestrictedVoice(room){
  const allowed=this.db.prepare(`SELECT 1 FROM peers p JOIN members m ON m.user_id=p.user_id AND m.room_id=p.room_id JOIN rooms r ON r.id=p.room_id WHERE p.id=? AND p.room_id=? AND ${canReceiveVoice}`);
  for(const ws of this.clients)if(ws.readyState===1&&ws.peer.room_id===room&&ws.peer.voice_group&&!allowed.get(ws.peer.id,room))ws.close(4004,'你没有访问这个分组的权限');
 }
 moveRobotMedia(id,voiceGroup){
  const media=this.mediaPeers?.get(id);
  for(const lane of ['main','audio','voice','music'])if(media?.[lane])media[lane].peer.voice_group=voiceGroup;
  for(const client of this.clients)client.directPeers?.delete(id);
  if(media?.main){media.main.musicDemand=null;media.main.refreshMusicProfiles?.()}
 }
 broadcastPresence(){const rooms=new Map();for(const ws of this.clients)if(ws.readyState===1&&ws.mediaLane==='main'&&ws.bufferedAmount<64000){const key=ws.peer.room_id+':'+ws.peer.voice_group;if(!rooms.has(key)){const peers=this.db.prepare(`SELECT p.*,u.name,u.avatar,m.media_locks,m.media_revision,(SELECT public_key FROM login_identities WHERE user_id=p.user_id ORDER BY created LIMIT 1) identity_key,CASE WHEN p.user_id=r.owner THEN 'owner' ELSE m.role END role FROM peers p JOIN users u ON u.id=p.user_id JOIN rooms r ON r.id=p.room_id JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id WHERE p.room_id=? AND p.voice_group=? AND p.seen>? AND ${canReceiveVoice} ORDER BY p.id`).all(ws.peer.room_id,ws.peer.voice_group,Date.now()-65000);rooms.set(key,JSON.stringify({type:'peers',peers}))}ws.send(rooms.get(key))}}
 async diagnose(value){
  if(value&&typeof value==='object'){
   const mapping=this.roomPorts.config(value.room);
   if(!mapping)throw Error('找不到该频道的端口设置');
   const {port,externalPort}=mapping,checks=[{name:'本机监听',...await probeEndpoint({address:'127.0.0.1',port,fp:this.fp},pinnedAgent)}];
   if(this.settings.address)checks.push({name:'映射外部入口',...await probeEndpoint({address:this.settings.address,port:externalPort,fp:this.fp},pinnedAgent)});
   const udp=this.roomPorts.voiceUDP(this.roomPorts.listeners.get(port),mapping);
   return {ok:checks.every(check=>check.ok),checks,port,externalPort,udpPort:mapping.udpPort??port,externalUDPPort:mapping.externalUDPPort??externalPort,voiceUDP:!!udp?.online,voiceUDPError:udp?.error||'',message:'外部探测从当前电脑发起；同机回环失败不等于朋友一定连不上。请结合两端测试结果判断。'};
  }
  const target=value?parseInvite(value):(this.target||this.lastAttempt);const checks=[];
  if(target)checks.push({name:'当前邀请入口',...await probeEndpoint(target,pinnedAgent)});
  else{if(!this.hostServer)return{ok:false,checks:[],message:'声栖本机服务尚未运行。请启动服务器，再检查监听端口。',port:this.port};checks.push({name:'本机监听',...await probeEndpoint({address:'127.0.0.1',port:this.port,fp:this.fp},pinnedAgent)});if(this.settings.address)checks.push({name:'映射外部入口',...await probeEndpoint({address:this.settings.address,port:this.info().externalPort,fp:this.fp},pinnedAgent)});const tunnel=this.p2pEntry.entry();if(tunnel)checks.push({name:'P2P 公网联络入口',...await probeEndpoint({...tunnel,fp:this.fp},pinnedAgent)});}
  return{ok:checks.length>0&&checks.every(c=>c.ok),checks,port:this.port,externalPort:this.info().externalPort,message:'外部探测从当前电脑发起；同机回环失败不等于朋友一定连不上。请结合两端测试结果判断。'};
 }
 isLocalNetwork(ip){
  ip=ip.replace(/^::ffff:/,'');if(ip==='::1'||ip.startsWith('127.'))return true;
  const number=s=>s.split('.').reduce((n,v)=>(n<<8)|Number(v),0)>>>0;
  if(!/^\d+\.\d+\.\d+\.\d+$/.test(ip))return false;
  return Object.values(networkInterfaces()).flat().some(n=>n&&n.family==='IPv4'&&!n.internal&&((number(ip)&number(n.netmask))===(number(n.address)&number(n.netmask))));
 }
 setPlaybackProcess({pid,rootPid,windowPid,started}={}){const root=Number(process.env.TONGPIN_PARENT_PID)||process.pid;if(!Number.isSafeInteger(pid)||pid<=0||!Number.isSafeInteger(windowPid)||windowPid<=0||rootPid!==root||!/^\d{15,20}$/.test(String(started||'')))throw Error('播放进程身份无效');if(this.playbackPID!==pid||this.playbackStarted!==started)this.screenAudioCapture.stop();this.playbackPID=pid;this.playbackStarted=started;this.playbackWindowPID=windowPid;this.playbackRootPID=root;return{ok:true}}
 startSystemAudio(){throw Error('请升级客户端并选择指定应用声音，不再采集所有系统声音')}
 async shareAudioStatus(){if(this.audioStatusJob)return this.audioStatusJob;const playback={id:this.playbackPID,started:this.playbackStarted,windowPid:this.playbackWindowPID,rootPid:this.playbackRootPID};this.audioStatusJob=diagnoseAudio({capture:this.screenAudioCapture,pid:process.pid,playback,version:this.info().version}).then(value=>{if(playback.id!==this.playbackPID||playback.started!==this.playbackStarted)value.desktop={available:false,code:'PLAYBACK_CHANGED',reason:'播放窗口刚发生变化，请重新检查'};return value}).finally(()=>{this.audioStatusJob=null});return this.audioStatusJob}
 audioConfigure(data){return this.audioPreferences.configure(data)}
 async channelAudioPrefs({account,patch}={}){
  const user=this.dedicated?null:await localUser(this);
  if(!user||user.id!==account)throw Object.assign(Error('请先登录本机账号'),{status:401});
  return {settings:channelAudioPreferences(this.db,account,patch)};
 }
 async startDesktopAudio(){if(this.dedicated)throw Error('请在客户端共享桌面声音');if(!this.playbackPID||!this.playbackStarted)throw Error('请从声栖客户端 EXE 打开后共享桌面声音');return this.screenAudioCapture.start({desktop:true,id:this.playbackPID,started:this.playbackStarted,windowPid:this.playbackWindowPID,rootPid:this.playbackRootPID,blocked:this.audioPreferences.list().map(value=>value.key)})}
 windowAudioSource(value){return this.screenAudioCapture.windowSource(value)}
 async shareAudioSources(){return{...await this.screenAudioCapture.sources(true),blocked:this.audioPreferences.list()}}
 async startShareAudio({id,started}={}){if(this.dedicated)throw Error('请在客户端共享应用声音');return this.screenAudioCapture.start({id,started,sharing:true})}
 async createTabCapture({browser='edge',quality='1080',open=true,audioOnly=false}={}){if(this.dedicated)throw Error('请在客户端共享标签页');if(!['edge','chrome'].includes(browser))throw Error('请选择 Edge 或 Chrome');if(!['720','1080','1440','2160'].includes(quality))throw Error('画质无效');const session=this.captureBridge.create(quality,audioOnly===true),url=this.gatewayOrigin+'/capture-tab#'+session.sender;try{if(open)await new Promise((resolve,reject)=>execFile(path.join(this.root,'NativeShell.exe'),['--capture-page',browser,url],{windowsHide:true,timeout:10000},error=>error?reject(Error('无法打开浏览器，请确认已安装所选浏览器')):resolve()));return{id:session.id,receiver:session.receiver,url}}catch(error){this.captureBridge.stop(session.receiver);throw error}}
 stopTabCapture({receiver}={}){return this.captureBridge.stop(receiver)}
 stopSystemAudio({ticket}={}){return this.screenAudioCapture.stop(ticket)}
 listMusicSources(){return this.musicCapture.sources()}
 startMusic({id,started}={}){return this.musicCapture.start({id,started})}
 stopMusic({ticket}={}){if(!ticket)return {ok:true};return this.musicCapture.stop(ticket)}
 maintenanceInfo(){return this.maintenance.info()}
 maintenanceScan({clean=false}={}){return this.maintenance.run(clean===true)}
 maintenanceConfigure(value){return this.maintenance.configure(value)}
 offlineStorage(data){
  if(this.dedicated)throw Error('离线账号只能在客户端本机管理');
  this.accountStorage??=new OfflineStorage(this);
  return data?.action==='remove'?this.accountStorage.remove(data):this.accountStorage.list();
 }
 async uninstallClient({action}={}){
  const program=process.env.TONGPIN_EXECUTABLE;
  if(this.dedicated||process.platform!=='win32'||process.env.TONGPIN_NATIVE_WINDOW!=='1'||!program||!path.isAbsolute(program)||!existsSync(program))throw Error('请在 Windows 客户端目录运行 Uninstall.exe');
  if(action==='folder'){
   await new Promise((resolve,reject)=>execFile(path.join(this.root,'NativeShell.exe'),['--reveal-file',program],{windowsHide:true,timeout:8000},error=>{
    if(error)reject(Error('无法打开声栖程序所在的文件夹，请确认程序仍在原位置'));
    else resolve();
   }));
   return {opened:true};
  }
  if(action==='start'){console.log('TONGPIN_UNINSTALL_OPEN');return {opened:true};}
  return {available:true};
 }
 pendingInvite(){
  if(this.dedicated)return {};
  const file=path.join(this.dataDir,'pending-invite.txt'),claim=file+'.'+randomUUID();
  try{renameSync(file,claim);}catch(error){if(error.code==='ENOENT')return {};throw error;}
  try{const value=readFileSync(claim,'utf8');if(value.length>4000)throw Error('邀请内容过长');return {invite:channelInviteInput(value)};}finally{unlinkSync(claim);}
 }
 storageInfo(){return this.location.info()}
 storageConfigure({base}={}){return this.location.configure(base)}
 storageChoose(initial){return new Promise((resolve,reject)=>execFile(path.join(this.root,'NativeShell.exe'),['--pick-folder',initial||this.location.info().pendingBase||this.location.info().base],{windowsHide:true,encoding:'utf8',timeout:0,env:{...process.env,TONGPIN_UI_LANGUAGE:this.languagePreference().language}},(error,out)=>{if(error){reject(Error('无法选择文件夹'));return}try{resolve(JSON.parse(out.replace(/^\uFEFF/,'')))}catch{reject(Error('文件夹选择失败'))}}))}
 async attachmentStorage({action='list',room,file}={}){
  const user=await localUser(this);
  if(!user)throw Error('请先登录');
  const rooms=this.db.prepare('SELECT id,name FROM rooms WHERE owner=? ORDER BY created DESC,id').all(user.id);
  if(!room&&action==='list')room=rooms[0]?.id;
  if(!room&&action==='list')return {rooms};
  const verify=()=>{if(!this.db.prepare('SELECT 1 FROM rooms WHERE id=? AND owner=?').get(room,user.id)||this.files.deleting.has(room))throw Error('只能管理本机创建的频道附件目录')};
  verify();
  const files=this.files;
  const read=()=>{
   const custom=!!files.uploadLocations.active(room);
   try{return {rooms,room,path:files.uploadDirectory(room).folder,custom}}
   catch{return {rooms,room,path:'',custom,error:'频道附件目录不可用，请检查磁盘和目录权限'}}
  };
  if(action==='list')return read();
  if(action==='reset'){files.uploadLocations.configure(room,null);return read()}
  if(action==='choose'){
   const selected=await this.storageChoose(read().path||this.location.info().base);
   if(selected.canceled)return {...read(),canceled:true};
   if((await localUser(this))?.id!==user.id)throw Error('登录身份已改变，请重试');
   verify();files.ensure(room);files.uploadLocations.configure(room,selected.path);return read();
  }
  if(action==='open'){
   if(this.target)throw Error('请在开服的电脑上打开频道附件目录');
   let folder;
   if(file){
    const row=this.db.prepare("SELECT * FROM attachments WHERE id=? AND room_id=? AND deleted=0 AND draft_id=''").get(file,room);
    if(!row)throw Error('此文件已经删除或过期');
    if(row.source_on_sender)throw Error('原件保存在发送者电脑，可通过聊天里的下载保存到本机');
    folder=path.dirname(files.attachmentPath(row));
   }else folder=files.uploadDirectory(room).folder;
   await new Promise((resolve,reject)=>execFile(path.join(this.root,'NativeShell.exe'),['--open-folder',folder],{windowsHide:true,timeout:8000},error=>error?reject(Error('无法打开频道附件目录')):resolve()));
   return {ok:true};
  }
  throw Error('未知的附件目录操作');
 }
 restart(){if(!this.onRestart)throw Error('请从正式 EXE 启动后重启');setTimeout(()=>this.onRestart(),100);return{ok:true}}
 claimWelcomeTour({page,visited=[]}={}){
  if(this.dedicated||!welcomePages.includes(page)||!Array.isArray(visited)||visited.length>3||visited.some(item=>!welcomePages.includes(item)))return{show:false};
  const file=path.join(this.dataDir,'welcome-tour.json');
  const saved=JSON.parse(readFileSync(file,'utf8')).seen;
  if(!Array.isArray(saved)||saved.some(item=>!welcomePages.includes(item)))return{show:false};
  const seen=new Set([...saved,...visited]);
  const show=!seen.has(page);seen.add(page);
  if(seen.size!==saved.length){
   writeFileSync(file+'.tmp',JSON.stringify({seen:[...seen]}));
   renameSync(file+'.tmp',file);
  }
  return{show};
 }
 languagePreference(value){const file=path.join(this.dataDir,'language.json');if(value!==undefined){if(!value||!['zh-CN','en','ja'].includes(value.language))throw Error('语言选项无效');writeFileSync(file,JSON.stringify({language:value.language}))}try{const saved=JSON.parse(readFileSync(file,'utf8'));if(['zh-CN','en','ja'].includes(saved.language))return saved}catch{}return{language:detectLanguage(process.env.TONGPIN_SYSTEM_LANGUAGE||Intl.DateTimeFormat().resolvedOptions().locale),source:'system'}}
 windowBehavior(value){const file=path.join(this.dataDir,'window-preferences.json');if(value!==undefined){if(!value||!['ask','minimize','exit'].includes(value.action))throw Error('关闭选项无效');writeFileSync(file,JSON.stringify({action:value.action}))}try{const saved=JSON.parse(readFileSync(file,'utf8'));if(['ask','minimize','exit'].includes(saved.action))return saved}catch{}return{action:'ask'}}
 emoji(){return new Promise((resolve,reject)=>execFile(path.join(this.root,'NativeShell.exe'),['--emoji'],{windowsHide:true,timeout:3000},error=>error?reject(Error('无法打开系统表情面板，请按 Win + .')):resolve({ok:true})))}
 colorTheme(value){
  const file=path.join(this.dataDir,'color-theme.json');
  if(value!==undefined){
   if(!isColorTheme(value?.theme))throw Error('颜色主题无效');
   atomicJSON(file,{theme:value.theme});this.appearanceTheme=value.theme;
  }else if(this.appearanceTheme===undefined){
   let saved;
   try{saved=JSON.parse(readFileSync(file,'utf8')).theme}catch{}
   this.appearanceTheme=isColorTheme(saved)?saved:defaultColorTheme;
  }
  return {theme:this.appearanceTheme};
 }
 updateStatus(){return this.updater.status()}
 updateCheck(){return this.updater.check()}
 updateConfigure(value){if(value==='current'){if(!this.target?.serverHosted)throw Error('请先连接你的独立服务器');value=makeInvite(this.target)}return this.updater.configure(value)}
 updateDownload(){return this.updater.download()}
 updateInstall(){return this.updater.install()}
 async body(req,limit=50000){const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>limit)throw Object.assign(Error('请求过长'),{status:413});chunks.push(c)}return Buffer.concat(chunks)}
 async hostRequest(req,res,listener,viaTunnel=false){
  try{
   if(req.url?.startsWith('/channel-file-archive/')){
    await this.channelArchives.serve(req,res,new URL(req.url,'https://tongpin.local'),this.channelListeners?.context.getStore()?.room);return;
   }

   const remoteAddress=viaTunnel?'p2p':req.socket.remoteAddress||'unknown';
   if(this.releases&&req.url?.startsWith('/updates/')){this.releases.serve(req,res);return}
   if(req.url?.startsWith('/room-status?')&&req.method==='GET'){
    if(req.headers.origin){res.writeHead(403);res.end();return}
    const code=new URL(req.url,'https://tongpin.local').searchParams.get('code');
    if(!/^(?:[A-F0-9]{10}|[A-F0-9]{32})$/.test(code||'')){res.writeHead(400);res.end();return}
    const room=this.db.prepare('SELECT id,name,status,network_mode,max_members FROM rooms WHERE code=?').get(code);
    const restricted=room?.network_mode==='lan'&&!this.isLocalNetwork(remoteAddress);
    const changed=room&&!restricted&&this.roomPorts.wrongListener(room.id,listener);
    const state=!room?'deleted':restricted?'restricted':changed?'endpoint_changed':room.status==='active'?'online':'paused';
    const details=room&&!restricted&&!changed?{name:room.name,maxMembers:room.max_members,online:this.db.prepare('SELECT COUNT(*) n FROM peers WHERE room_id=? AND seen>?').get(room.id,Date.now()-65000).n}:{};
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({protocol:'tongpin-room-status-v1',code,state,...details}));return;
   }
   if(!viaTunnel&&!this.isLocalNetwork(remoteAddress)&&!this.db.prepare("SELECT 1 FROM rooms WHERE status='active' AND network_mode IN ('portmap','p2p') LIMIT 1").get()){res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'房主仅开放了局域网频道，异地请使用端口映射频道或组网工具'}));return}
   if(req.url==='/health'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({protocol:'tongpin-host-v2',serverHosted:!!this.dedicated,identityProtocol:1,mediaProtocol:3}));return}
   if(req.url?.startsWith('/api/robots/')){if(req.headers.origin){res.writeHead(403);res.end();return}await this.robots.api(req,res,req.headers.cookie||'');return}
   if(req.url?.startsWith('/api/watch-stream?')){await this.watchRelay.serve(req,res);return}
   if(req.url?.startsWith('/api/files/')){if(req.headers.origin){res.writeHead(403);res.end();return}await this.files.handle(req,res,req.headers.cookie||'',true);return}
   if(!req.url?.startsWith('/api/')||!['GET','POST'].includes(req.method)){res.writeHead(404);res.end();return}
   // No browser-origin API access on the external listener. Desktop peers use TLS-pinned native requests.
   if(req.headers.origin){res.writeHead(403);res.end('请使用声栖桌面客户端');return}
   const raw=await this.body(req,req.url?.split('?')[0]==='/api/watch-source'?524288:50000),result=await this.core(req.method,req.url,raw,req.headers.cookie||'',remoteAddress,true,{listener});
   const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...Object.fromEntries(result.headers)};
   let bytes=Buffer.from(await result.arrayBuffer());
   if(result.ok&&hydratedRoutes.has(req.url.split('?')[0])&&bytes.length>=8192&&
      /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'')){
    // Compress chat in the worker pool so a large history page does not hold
    // up the event loop that forwards microphone and music packets.
    const compressed=await new Promise((resolve,reject)=>gzipBuffer(bytes,{level:1},(error,value)=>error?reject(error):resolve(value)));
    if(compressed.length<bytes.length){
     bytes=compressed;headers['Content-Encoding']='gzip';headers['Vary']='Accept-Encoding';
     delete headers['content-length'];headers['Content-Length']=String(bytes.length);
    }
   }
   res.writeHead(result.status,headers);res.end(bytes);
  }catch(e){if(!res.headersSent)res.writeHead(e.status||500);res.end(JSON.stringify({error:e.message||'房主服务异常'}))}
 }
 async primaryAddress(){this.primaryLAN=this.localAddresses()[0]||''}
 async startGateway(){
  if(!this.dedicated)try{
   const file=path.join(this.dataDir,'welcome-tour.json');
   if(!existsSync(file)){
    // Upgrades may have lost the previous loopback origin and its localStorage.
    const existingProfile=this.db.prepare("SELECT 1 FROM users WHERE email NOT LIKE '%@robot.invalid' LIMIT 1").get();
    mkdirSync(this.dataDir,{recursive:true});
    writeFileSync(file,JSON.stringify({seen:existingProfile?welcomePages:[]}),{flag:'wx'});
   }
  }catch{} // An unreadable profile must never cause onboarding to repeat.
  await this.primaryAddress();
  const server=http.createServer((req,res)=>this.gatewayRequest(req,res));server.requestTimeout=0;server.headersTimeout=10000;
  server.on('upgrade',(req,socket,head)=>{
   if(this.platformRuntime&&!this.platformRuntime.authorize(req,true)){socket.destroy();return}
   if(req.headers.origin!==this.gatewayOrigin||this.terminalPanel&&req.headers.host!==new URL(this.gatewayOrigin).host){socket.destroy();return}
   if(req.url?.startsWith('/robot-media?')||req.url?.startsWith('/robot-external-pcm?')){this.robots.socket(req,socket,head,this.proxyWss);return}
   const u=new URL(req.url,this.gatewayOrigin);
   if(this.terminalPanel&&u.pathname!=='/native-audio'){socket.destroy();return}
   if(u.pathname==='/capture-tab-signal'){const ticket=u.searchParams.get('ticket'),role=u.searchParams.get('role');if(!this.captureBridge.canAttach(ticket,role)){socket.destroy();return}this.proxyWss.handleUpgrade(req,socket,head,ws=>this.captureBridge.attach(ws,ticket,role));return}
   if(u.pathname==='/native-audio'){
    const capture=[this.musicCapture,this.screenAudioCapture].find(item=>item.session?.ticket===u.searchParams.get('ticket'));const session=capture?.session;if(!session||session.used){socket.destroy();return}
    this.proxyWss.handleUpgrade(req,socket,head,ws=>capture.attach(ws,u.searchParams.get('ticket')));return;
   }
   if(u.pathname==='/desktop-lifecycle'){
    this.proxyWss.handleUpgrade(req,socket,head,ws=>{this.lifecycleClients.add(ws);clearTimeout(this.lifecycleQuitTimer);ws.on('close',()=>{this.lifecycleClients.delete(ws);if(this.autoQuitUI&&!this.closed&&!this.lifecycleClients.size)this.lifecycleQuitTimer=setTimeout(()=>{if(!this.lifecycleClients.size)this.onQuit?.()},3500)});ws.on('error',()=>{})});return;
   }
   if(u.pathname!=='/media'){socket.destroy();return}
   this.proxyWss.handleUpgrade(req,socket,head,ws=>this.proxyMedia(ws,req.url));
  });
  let preferred=this.terminalPanel?.preferredPort||0;try{const saved=JSON.parse(readFileSync(path.join(this.dataDir,'gateway-port.json'),'utf8')).port;if(!preferred&&validPort(saved)&&saved>=20000)preferred=saved}catch{}const listen=port=>new Promise((resolve,reject)=>{const failed=error=>{server.off('listening',ready);reject(error)},ready=()=>{server.off('error',failed);resolve()};server.once('error',failed);server.once('listening',ready);server.listen(port,'127.0.0.1')});for(let attempt=0;attempt<24;attempt++){const selected=preferred||20000+randomBytes(2).readUInt16BE()%30000;if(this.terminalPanel?.reserves(selected)){preferred=0;continue}try{await listen(selected);break}catch(error){if(error.code!=='EADDRINUSE'||attempt===23)throw error;preferred=0}}if(!server.listening)throw Error('找不到可用的本机管理端口');try{writeFileSync(path.join(this.dataDir,'gateway-port.json'),JSON.stringify({port:server.address().port}))}catch{}this.gateway=server;this.gatewayOrigin='http://127.0.0.1:'+server.address().port;this.maintenance.start();if(!this.dedicated){void this.roomPorts.restore().catch(()=>{});void this.restoreP2POrigins().catch(error=>console.warn('P2P 入口恢复失败',error.code||error.message));}return this.gatewayOrigin;
 }
 async gatewayRequest(req,res){
  try{
   if(this.platformRuntime&&!this.platformRuntime.authorize(req)){res.writeHead(403);res.end();return}
   if(req.headers.host!==new URL(this.gatewayOrigin).host){res.writeHead(403);res.end();return}
   if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==this.gatewayOrigin){res.writeHead(403);res.end();return}
   if(this.terminalPanel&&await this.terminalPanel.handle(req,res))return;
   if(req.url?.startsWith('/desktop/companion-skins/')){
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}
    const image=companionSkinAsset(this.dataDir,new URL(req.url,this.gatewayOrigin).pathname);
    if(!image){res.writeHead(404);res.end();return}
    res.writeHead(200,{'Content-Type':'image/png','Content-Length':image.length,'Cache-Control':'private, max-age=31536000, immutable',
     'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:image);return;
   }
   if(new URL(req.url,this.gatewayOrigin).pathname.startsWith('/service-console/')){await this.robots.consoles.request(req,res,new URL(req.url,this.gatewayOrigin));return}
   if(['/plugin-window','/plugin-window-state','/plugin-window-rpc'].includes(new URL(req.url,this.gatewayOrigin).pathname)){await this.robots.panels.native(req,res,new URL(req.url,this.gatewayOrigin));return}
   if(req.url==='/robot-plugin-frame'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts"});res.end(readFileSync(path.join(this.root,'public/robot-plugin-frame.html')));return}
   if(req.url==='/robot-page'||req.url==='/robot-page.js'){const script=req.url.endsWith('.js');res.writeHead(200,{'Content-Type':script?'text/javascript':'text/html','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self' "+this.gatewayOrigin.replace('http:','ws:')+"; media-src 'self' blob:; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'"});res.end(script?readFileSync(path.join(this.root,'public/robot-page.js')):'<p>声栖本地机器人</p><script src="/robot-page.js"></script>');return}
   if(['/robot-hub-state','/robot-state','/robot-audio','/robot-plugin-package','/robot-plugin-state','/robot-plugin-rpc'].includes(new URL(req.url,this.gatewayOrigin).pathname)){await this.robots.native(req,res,new URL(req.url,this.gatewayOrigin));return}
   if(req.url==='/capture-language.js'){if(req.method!=='GET'){res.writeHead(405);res.end();return}res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end('window.__tongpinLanguage='+JSON.stringify(this.languagePreference().language)+';');return}
   if(req.url==='/capture-tab'||req.url==='/capture-tab.js'){if(req.method!=='GET'){res.writeHead(405);res.end();return}const script=req.url.endsWith('.js'),file=path.join(this.root,'public',script?'capture-tab.js':'capture-tab.html');res.writeHead(200,{'Content-Type':script?'text/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' "+this.gatewayOrigin.replace('http:','ws:')+"; media-src blob:; frame-ancestors 'none'; base-uri 'none'"});res.end(readFileSync(file));return}
   if(req.url?.startsWith('/watch-media/')){try{await this.watchMedia.serve(req,res)}catch(e){if(res.headersSent){res.destroy();return}throw e}return}
   if(req.url?.startsWith('/desktop/friends/preview?')){if(!['GET','HEAD'].includes(req.method))throw Object.assign(Error('请求方式无效'),{status:405});try{await this.friends.chat.preview(req,res,new URL(req.url,this.gatewayOrigin))}catch(error){if(res.headersSent){res.destroy();return}throw error}return}
   if(req.url?.startsWith('/desktop/friends/file?')){if(req.method!=='GET')throw Object.assign(Error('请求方式无效'),{status:405});try{await this.friends.chat.download(req,res,new URL(req.url,this.gatewayOrigin))}catch(e){if(res.headersSent){res.destroy(e);return}throw e}return}
   if(req.url?.split('?')[0]==='/desktop/plugin-service'){
    if(req.headers['x-tongpin-token']!==this.gatewayToken||req.headers.origin&&req.headers.origin!==this.gatewayOrigin){res.writeHead(403);res.end();return}
    if(req.method==='GET'){await this.robotsServiceDownload(new URL(req.url,this.gatewayOrigin).searchParams.get('id'),req,res);return}
    if(req.method==='POST'){const result=await this.robotsStageService(req);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result));return}
    res.writeHead(405);res.end();return;
   }
   if(req.url?.startsWith('/desktop/releases')){if(req.method!=='POST'||req.headers['x-tongpin-token']!==this.gatewayToken||!this.releases){res.writeHead(403);res.end();return}const notes=new URL(req.url,this.gatewayOrigin).searchParams.get('notes')||'';const release=await this.releases.publish(req,notes);res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({release}));return}
   if(req.url==='/desktop-bridge.js'){
    const script="window.__tongpinLanguage="+JSON.stringify(this.languagePreference().language)+";window.tongpinServer="+JSON.stringify(!!this.dedicated)+";(()=>{const call=async(method,...args)=>{const r=await fetch('/desktop/rpc',{method:'POST',headers:{'Content-Type':'application/json','X-Tongpin-Token':"+JSON.stringify(this.gatewayToken)+"},body:JSON.stringify({method,args}),keepalive:method==='channelAudioPrefs'});const d=await r.json();if(!r.ok)throw Error(window.__tongpinTranslate?.(d.error)||d.error||'操作失败');return d};window.tongpin=Object.freeze({claimWelcomeTour:d=>call('claimWelcomeTour',d),languagePreference:d=>call('languagePreference',...(d===undefined?[]:[d])),p2pEntryInfo:()=>call('p2pEntryInfo'),p2pCheck:d=>call('p2pCheck',d||{}),p2pOpenOrigin:d=>call('prepareP2PLine',d),p2pSelectLine:d=>call('selectP2PLine',d),p2pEntryConfigure:d=>call('p2pEntryConfigure',d),mainConnectionInfo:()=>call('mainConnectionInfo'),mainConnect:d=>call('mainConnect',d),robotsDocs:()=>call('robotsDocs'),robotsExample:d=>call('robotsExample',d),serverHomeInfo:()=>call('serverHomeInfo'),serverHomeConfigure:d=>call('serverHomeConfigure',d),serverHomeImport:d=>call('serverHomeImport',d),serverHomeOpen:()=>call('serverHomeOpen'),serverMainMonitor:()=>call('serverMainMonitor'),serverMainStatus:()=>call('serverMainStatus'),serverMainConfigure:d=>call('serverMainConfigure',d),serverMainDiagnose:()=>call('serverMainDiagnose'),nativePicker:true,info:()=>call('info'),securityInfo:()=>call('securityInfo'),friendsProfile:d=>call('friendsProfile',d),friendsState:d=>call('friendsState',d),friendsChat:d=>call('friendsChat',d),friendsCall:d=>call('friendsCall',d),friendsConfigure:d=>call('friendsConfigure',d),friendsAction:d=>call('friendsAction',d),friendsPresence:d=>call('friendsPresence',d),friendsRoom:d=>call('friendsRoom',d),friendsJoin:d=>call('friendsJoin',d),watchProgress:d=>call('watchProgress',d),watchResolve:d=>call('watchResolve',d),watchChooseFile:()=>call('watchChooseFile'),watchRequests:d=>call('watchRequests',d),watchShare:d=>call('watchShare',d),watchRelease:d=>call('watchRelease',d),roomMusic:d=>call('roomMusic',d),robotsSettings:d=>call('robotsSettings',d),robotsDebug:d=>call('robotsDebug',d),robotsPolicy:d=>call('robotsPolicy',d),robotsPanel:d=>call('robotsPanel',d),robotsStageService:async(file,metadata)=>{const r=await fetch('/desktop/plugin-service',{method:'POST',headers:{'X-Tongpin-Token':"+JSON.stringify(this.gatewayToken)+",'X-Tongpin-Service-Package':btoa(JSON.stringify(metadata)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')},body:file});const v=await r.json();if(!r.ok)throw Error(v.error||'插件服务上传失败');return v},robotsServiceDownload:async id=>{const r=await fetch('/desktop/plugin-service?id='+encodeURIComponent(id),{headers:{'X-Tongpin-Token':"+JSON.stringify(this.gatewayToken)+"}});if(!r.ok)throw Error('无法读取插件服务');return r.blob()},robotsInspect:d=>call('robotsInspect',d),robotsList:d=>call('robotsList',d),robotsReload:d=>call('robotsReload',d),robotsInstall:d=>call('robotsInstall',d),robotUpdates:d=>call('robotUpdates',d),robotsRemove:d=>call('robotsRemove',d),robotsAttach:d=>call('robotsAttach',d),robotsDetach:d=>call('robotsDetach',d),robotsExport:d=>call('robotsExport',d),robotsFolder:()=>call('robotsFolder'),localRooms:d=>call('localRooms',d),savedList:d=>call('savedList',d),desktopNotices:d=>call('desktopNotices',d),desktopCaptionFeed:d=>call('desktopCaptionFeed',d),colorTheme:d=>call('colorTheme',d),desktopSkin:d=>call('desktopSkin',d),desktopActivity:d=>call('desktopActivity',...(d===undefined?[]:[d])),localWeather:d=>call('localWeather',d||{}),localHolidays:d=>call('localHolidays',d),desktopCaption:d=>call('desktopCaption',d),savedSave:d=>call('savedSave',d),savedUpdate:d=>call('savedUpdate',d),savedRemove:d=>call('savedRemove',d),savedConnect:d=>call('savedConnect',d),savedMembership:d=>call('savedMembership',d),maintenanceInfo:()=>call('maintenanceInfo'),maintenanceScan:d=>call('maintenanceScan',d),maintenanceConfigure:d=>call('maintenanceConfigure',d),storageInfo:()=>call('storageInfo'),offlineStorage:d=>call('offlineStorage',d),uninstallClient:d=>call('uninstallClient',d),pendingInvite:()=>call('pendingInvite'),storageChoose:()=>call('storageChoose'),storageConfigure:d=>call('storageConfigure',d),attachmentStorage:d=>call('attachmentStorage',d),restart:()=>call('restart'),setPlaybackProcess:d=>call('setPlaybackProcess',d),shareAudioStatus:()=>call('shareAudioStatus'),desktopAudioStart:()=>call('startDesktopAudio'),windowAudioSource:d=>call('windowAudioSource',d),shareAudioSources:()=>call('shareAudioSources'),audioConfigure:d=>call('audioConfigure',d),channelAudioPrefs:d=>call('channelAudioPrefs',d),shareAudioStart:d=>call('startShareAudio',d),tabCaptureStart:d=>call('createTabCapture',d),tabCaptureStop:d=>call('stopTabCapture',d),systemAudioStart:()=>call('startSystemAudio'),systemAudioStop:d=>call('stopSystemAudio',d),windowBehavior:d=>call('windowBehavior',...(d===undefined?[]:[d])),configure:d=>call('configure',d),ports:d=>call('changePorts',d),detectIP:()=>call('detectPublicIP'),invite:(code,scope,address,lineId)=>call('getInvite',code,scope,address,false,lineId),connect:value=>call('connect',value),local:()=>call('local'),stop:()=>call('stopHost'),start:()=>call('startHost',true),musicSources:()=>call('listMusicSources'),musicStart:s=>call('startMusic',s),musicStop:d=>call('stopMusic',d),serverStatus:()=>call('serverStatus'),serverStart:()=>call('serverStart'),serverRelease:()=>call('serverRelease'),serverUpdateInvite:()=>call('serverUpdateInvite'),publishRelease:async(file,notes)=>{const response=await fetch('/desktop/releases?'+new URLSearchParams({notes}),{method:'POST',headers:{'X-Tongpin-Token':"+JSON.stringify(this.gatewayToken)+",'Content-Type':'application/octet-stream'},body:file});const result=await response.json();if(!response.ok)throw Error(result.error||'发布失败');return result},serverConfigure:d=>call('serverConfigure',d),serverCreate:d=>call('serverCreate',d),emoji:()=>call('emoji'),updateStatus:()=>call('updateStatus'),updateCheck:()=>call('updateCheck'),updateConfigure:v=>call('updateConfigure',v),updateDownload:()=>call('updateDownload'),updateInstall:()=>call('updateInstall'),rememberLogin:d=>call('rememberLogin',d),serverInvite:(id,scope,address)=>call('serverInvite',id,scope,address),diagnose:value=>call('diagnose',value),serverKick:d=>call('serverKick',d),serverRole:d=>call('serverRole',d),serverManage:d=>call('serverManage',d),...Object.fromEntries("+JSON.stringify(this.serverMethods||[])+".map(method=>[method,(...args)=>call(method,...args)]))})})();";
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'});res.end(script+"window.dispatchEvent(new Event('tongpin-desktop-bridge-ready'));"+(this.autoQuitUI?";(()=>{const ws=new WebSocket(location.origin.replace('http:','ws:')+'/desktop-lifecycle');ws.onerror=()=>{};window.addEventListener('pagehide',()=>ws.close())})()":''));return;
   }
   if(req.url==='/desktop/rpc'||req.url==='/desktop/quit'){
    if(req.method!=='POST'||req.headers['x-tongpin-token']!==this.gatewayToken){res.writeHead(403);res.end();return}
    if(req.url==='/desktop/quit'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"ok":true}');setTimeout(()=>this.onQuit?.(),50);return}
    const body=await this.body(req,companionSkinRequestLimit);
    const {method,args=[]}=JSON.parse(body.toString()||'{}');
    if(body.length>2097152&&(method!=='desktopSkin'||args?.[0]?.action!=='import'))
     throw Object.assign(Error('请求过长'),{status:413});
    if(!['desktopNotices','desktopCaptionFeed','colorTheme','desktopSkin','desktopActivity','localWeather','localHolidays','desktopCaption','watchProgress','watchResolve','watchChooseFile','watchRequests','watchShare','watchRelease','robotsDebug','robotsPolicy','roomMusic','robotsSettings','robotsPanel','windowAudioSource','languagePreference','claimWelcomeTour','p2pEntryInfo','p2pEntryConfigure','p2pCheck','prepareP2PLine','selectP2PLine','mainConnectionInfo','mainConnect','robotsDocs','robotsExample','friendsProfile','friendsState','friendsChat','friendsCall','friendsConfigure','friendsAction','friendsPresence','friendsRoom','friendsJoin','robotsInspect','robotsList','robotsReload','robotsInstall','robotUpdates','robotsRemove','robotsAttach','robotsDetach','robotsExport','robotsFolder','info','securityInfo','localRooms','savedList','savedSave','savedUpdate','savedRemove','savedConnect','savedMembership','maintenanceInfo','maintenanceScan','maintenanceConfigure','storageInfo','offlineStorage','uninstallClient','pendingInvite','storageChoose','storageConfigure','attachmentStorage','restart','setPlaybackProcess','startSystemAudio','stopSystemAudio','shareAudioSources','audioConfigure','channelAudioPrefs','startShareAudio','startDesktopAudio','shareAudioStatus','createTabCapture','stopTabCapture','windowBehavior','emoji','updateStatus','updateConfigure','updateCheck','updateDownload','updateInstall','rememberLogin','diagnose','configure','changePorts','detectPublicIP','getInvite','connect','local','stopHost','startHost','listMusicSources','startMusic','stopMusic',...(this.serverMethods||[])].includes(method)||!Array.isArray(args)){res.writeHead(400);res.end();return}
    if(method==='robotsInstall'&&args[0]?.folder!==true)throw Object.assign(Error('请导入完整的机器人插件文件夹'),{status:400});
    const result=await this[method](...args);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result));return;
   }
   if(req.url?.startsWith('/desktop/attachment-viewer/')&&!this.dedicated){await this.attachmentViewers.serve(req,res,new URL(req.url,this.gatewayOrigin));return}
   if(req.url?.startsWith('/api/files/')){await this.gatewayFiles(req,res);return}
   if(req.url?.startsWith('/api/')){
    if(!['GET','POST'].includes(req.method)){res.writeHead(405);res.end();return}
    const raw=await this.body(req,req.url?.split('?')[0]==='/api/watch-source'?524288:50000),result=await this.gatewayAPI(req,raw);
    res.writeHead(result.status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(result.body);return;
   }
   if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}
   const pathname=new URL(req.url,this.gatewayOrigin).pathname,file=path.resolve(this.root,'public','.'+(pathname==='/'?'/index.html':decodeURIComponent(pathname))),base=path.join(this.root,'public')+path.sep;
   if(!file.startsWith(base)||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404);res.end();return}
   const viewer=pathname==='/attachment-window.html';
   res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':viewer?"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self' blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'":"frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",'Referrer-Policy':'no-referrer'});res.end(req.method==='HEAD'?undefined:path.basename(file)==='index.html'?readFileSync(file,'utf8').replace('<head>','<head><script src="/desktop-bridge.js"></script>'):readFileSync(file));
   }catch(e){if(res.headersSent){res.destroy();return}res.writeHead(e.status||502,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message||'无法连接房主',...(typeof e.code==='string'?{code:e.code}:{})}))}
 }
 mediaUDPOfferPort(mapping,hostHeader,localProxy){
  if(mapping.udpPort==null&&mapping.externalUDPPort==null)return undefined;
  const local=mapping.udpPort??mapping.port,external=mapping.externalUDPPort??mapping.externalPort;
  if(local===external||localProxy)return local;
  let entry;
  try{entry=new URL('https://'+hostHeader)}catch{return external}
  const tcp=Number(entry.port||443);
  if(mapping.port!==mapping.externalPort&&tcp===mapping.port)return local;
  const host=entry.hostname.toLowerCase().replace(/^\[|\]$/g,''),configured=String(mapping.address??this.settings.address??'').toLowerCase().replace(/^\[|\]$/g,'');
  if(host===configured)return external;
  if(tcp===mapping.port&&(host==='127.0.0.1'||host==='localhost'||host==='::1'||this.localAddresses().includes(host)))return local;
  return external;
 }
 voiceNeedsHeadroom(group){
  const voice=group?.voice;
  return Date.now()<(group?.voicePressureUntil||0)||(voice?.bufferedAmount||0)>VOICE_PRESSURE_BYTES||!!voice?.voiceUDP?.needsBandwidth();
 }
 async authorizeSocket(req,socket,head,listener,ingress=listener){
  try{
   if(req.headers.origin){socket.destroy();return}
   if(req.url?.startsWith('/watch-relay?')){this.watchRelay.upgrade(req,socket,head);return}
   const url=new URL(req.url,'https://tongpin.local');if(url.pathname!=='/media')throw Error();
   const response=await this.core('GET','/api/auth/me',null,req.headers.cookie||'');const {user}=await response.json();if(!user)throw Error();
   const peer=this.db.prepare(`SELECT p.id,p.room_id,p.user_id,p.voice_group FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id JOIN rooms r ON r.id=p.room_id WHERE p.client_protocol=3 AND p.id=? AND p.room_id=? AND p.user_id=? AND p.seen>? AND ${canReceiveVoice}`).get(url.searchParams.get('peer'),url.searchParams.get('room'),user.id,Date.now()-65000);if(!peer||peer.voice_group===TEXT_ONLY_GROUP||listener?.channelRoom&&listener.channelRoom!==peer.room_id)throw Error();
   if(this.roomPorts.wrongListener(peer.room_id,listener))throw Error();
   const room=this.db.prepare('SELECT status,network_mode FROM rooms WHERE id=?').get(peer.room_id);if(!room||room.status!=='active'||(room.network_mode==='lan'&&(req.p2pIngress||!this.isLocalNetwork(req.socket.remoteAddress||''))))throw Error();
   const lane=url.searchParams.get('lane');
   const useUDP=(lane==='voice'||lane==='music')&&url.searchParams.get('voiceUdp')==='1'&&ingress===listener;
   const mapping=useUDP&&(listener?.channelPorts||this.roomPorts.config(peer.room_id));
   const udp=useUDP&&this.roomPorts.voiceUDP(listener,this.dedicated?null:mapping);
   const localProxy=url.searchParams.get('voiceUdpLocal')==='1'&&['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress);
   const voiceUDPPort=mapping?this.mediaUDPOfferPort(mapping,req.headers.host,localProxy):undefined;
   this.hostWss.handleUpgrade(req,socket,head,ws=>this.hostWss.emit('connection',ws,{...peer,lane:['audio','voice','music'].includes(lane)?lane:'main',voiceUDP:udp,voiceUDPPort,compactVoice:lane==='voice'&&['3','4'].includes(url.searchParams.get('voiceUdpFormat')),repairVoice:lane==='voice'&&url.searchParams.get('voiceUdpFormat')==='4',listener,ingress,sessionHash:digest((req.headers.cookie||'').match(/(?:^|;\s*)tp_session=([^;]+)/)?.[1]||'').toLowerCase()}));
  }catch{socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')}
 }
 acceptMedia(ws,peer){
  peer.voice_group||='';
  ws.on('error',()=>{});
  this.mediaPeers||=new Map();const lane=['audio','voice','music'].includes(peer.lane)?peer.lane:'main';let group=this.mediaPeers.get(peer.id);if(lane!=='main'&&group?.main?.readyState!==1){ws.close(1013,'主媒体连接尚未就绪');return}if(!group){group={};this.mediaPeers.set(peer.id,group)}const previous=group[lane];group[lane]=ws;if(previous&&previous!==ws)previous.terminate();ws.mediaLane=lane;clearTimeout(this.departures.get(peer.id));this.departures.delete(peer.id);ws.peer=peer;ws.directPeers=new Set();ws._socket?.setNoDelay(true);ws.isAlive=true;ws.missedPongs=0;ws.on('pong',()=>{ws.isAlive=true;ws.missedPongs=0});const heartbeat=setInterval(()=>{if(!ws.isAlive&&++ws.missedPongs>=3){ws.terminate();return}ws.isAlive=false;ws.ping();try{if(peer.sessionHash&&!this.db.prepare('SELECT 1 FROM sessions WHERE token=? AND user_id=? AND expires>?').get(peer.sessionHash,peer.user_id,Date.now())){ws.close(1012,'登录已更新，正在重新连接');return}const result=this.db.prepare('UPDATE peers SET seen=? WHERE id=?').run(Date.now(),peer.id);if(!result.changes)ws.terminate()}catch{ws.terminate()}},10000);heartbeat.unref();ws.on('close',()=>clearInterval(heartbeat));
  // A native WS pong is independent of the WebView's busy UI thread. Probe the actual audio route.
  if(lane!=='main'){let pending=null;const probe=setInterval(()=>{if(ws.readyState!==1)return;if(pending&&performance.now()-pending.at<6000)return;const bytes=randomBytes(8);pending={bytes,at:performance.now()};try{ws.ping(bytes)}catch{}},2000);probe.unref();ws.on('pong',bytes=>{if(pending&&bytes.equals(pending.bytes)){ws.networkHealth=connectionSample(ws.networkHealth,performance.now()-pending.at);pending=null}});ws.on('close',()=>clearInterval(probe))}
  ws.lastSecond=Date.now();ws.packetCount=0;ws.bytes=0;ws.keyWait=new Set();this.clients.add(ws);
  let peersInRoom=this.mediaPeers;
  if(this.mediaRooms){
   peersInRoom=this.mediaRooms.get(peer.room_id);
   if(!peersInRoom){peersInRoom=new Map();this.mediaRooms.set(peer.room_id,peersInRoom);}
   peersInRoom.set(peer.id,group);
  }
  if(lane==='main')for(const other of this.clients)if(other!==ws&&other.mediaLane==='main'&&other.peer.room_id===peer.room_id&&other.peer.voice_group===peer.voice_group&&other.readyState===WebSocket.OPEN)other.send(JSON.stringify({type:'keyframe'}));
  const senderPolicyQuery=this.db.prepare(`SELECT p.mic,p.sharing,p.camera,p.music,p.deaf,p.voice_group,m.media_locks,m.role FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id JOIN rooms r ON r.id=p.room_id WHERE p.id=? AND p.user_id=? AND p.room_id=? AND r.status='active' AND ${canReceiveVoice} AND EXISTS(SELECT 1 FROM sessions WHERE token=? AND user_id=p.user_id AND expires>?)`),controlledRoomQuery=this.db.prepare("SELECT 1 FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id WHERE p.room_id=? AND p.voice_group='' AND p.seen>? AND m.media_locks<>0 LIMIT 1"),groupTargetQuery=this.db.prepare('SELECT id FROM peers WHERE id=? AND room_id=? AND voice_group=? AND seen>?'),receiverPolicyQuery=this.db.prepare(`SELECT p.deaf,p.room_id,p.voice_group,m.media_locks,m.role FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id JOIN rooms r ON r.id=p.room_id WHERE p.id=? AND ${canReceiveVoice}`);
  const groupLocked=()=>!!peer.voice_group||!!controlledRoomQuery.get(peer.room_id,Date.now()-65000);
  const sharesRoom=receiver=>receiver?.peer.room_id===peer.room_id&&receiver.peer.voice_group===peer.voice_group;
  const refreshLiveProfiles=()=>{
   if(!ws.liveTracks?.length||ws.readyState!==1||ws.bufferedAmount>16000)return;
   const demand={screen:[],camera:[]},controlled=groupLocked();
   for(const [id,g] of peersInRoom){
    if(id===peer.id||g.main?.readyState!==1||!sharesRoom(g.main)||!controlled&&g.main.directPeers?.has(peer.id))continue;
    const policy=receiverPolicyQuery.get(id);
    if(!policy||policy.role==='robot'||policy.room_id!==peer.room_id||policy.voice_group!==peer.voice_group)continue;
    for(const stream of ws.liveTracks)demand[stream].push(requestedLiveProfile(g,peer.id,stream));
   }
   const profiles=Object.fromEntries(liveStreams.map(stream=>[stream,liveProfileSet(demand[stream])]));
   const value=JSON.stringify({type:'live-profiles',profiles});
   if(value===ws.liveDemand)return;
   ws.liveDemand=value;ws.liveProfiles=profiles;ws.send(value,{compress:false});
  };
  const refreshMusicProfiles=()=>{
   if(!ws.musicVariants||ws.readyState!==1)return;
   const profiles=new Set(),controlled=groupLocked();
   for(const[id,g]of peersInRoom){
    const connection=[g.main,g.music,g.audio].find(socket=>socket?.readyState===1&&sharesRoom(socket));
    if(id===peer.id||!connection||(!controlled&&g.main?.directPeers?.has(peer.id)))continue;
    const policy=receiverPolicyQuery.get(id);if(!policy||policy.room_id!==peer.room_id||policy.voice_group!==peer.voice_group||policy.role==='robot'||policy.deaf||(policy.media_locks&2))continue;
    const selected=listenerQuality(g),networkLevel=listenerNetworkHealth(g);profiles.add(selected);
    if(g.main?.readyState===1&&g.main.bufferedAmount<16000&&(g.announcedQuality!==selected||g.announcedNetwork!==networkLevel||Date.now()-(g.qualityAt||0)>3000)){
     g.announcedQuality=selected;g.announcedNetwork=networkLevel;g.qualityAt=Date.now();g.main.send(JSON.stringify({type:'music-quality',value:musicQuality(g.listenQuality),active:selected,supported:true,mode:'selected',networkLevel}),{compress:false});
    }
   }
   const value=JSON.stringify({type:'music-profiles',profiles:[...profiles].sort()});if(value!==ws.musicDemand||Date.now()-(ws.demandAt||0)>10000){ws.musicDemand=value;ws.demandAt=Date.now();ws.send(value,{compress:false})}
  };
  if(lane==='main'){
   clearTimeout(group.mainGrace);group.mainGrace=null;
   ws.refreshMusicProfiles=refreshMusicProfiles;ws.refreshLiveProfiles=refreshLiveProfiles;
   const qualityTimer=setInterval(()=>{refreshMusicProfiles();refreshLiveProfiles()},1000);
   qualityTimer.unref();ws.once('close',()=>clearInterval(qualityTimer));
  }
  const receiveMedia=(raw,binary)=>{
   const sender=senderPolicyQuery.get(peer.id,peer.user_id,peer.room_id,peer.sessionHash||'',Date.now());if(!sender||sender.voice_group!==peer.voice_group){ws.close(4004,'连接身份或登录已失效，请重新进入');return}
   if(!binary){const now=Date.now(),elapsed=Math.max(0,now-(ws.textAt||now))/1000;ws.textAt=now;ws.textCount=Math.max(0,(ws.textCount||0)-elapsed*240)+1;ws.textBytes=Math.max(0,(ws.textBytes||0)-elapsed*256000)+raw.length;if(raw.length>45000||ws.textCount>480||ws.textBytes>512000){ws.close(1008,'控制消息速率过高');return}try{const obj=JSON.parse(raw.toString());
    if(obj.type==='media-udp-fallback'){
     if(lane==='voice')ws.voiceUDP?.fallback();
     if(lane==='music')ws.musicUDP?.path.fallback();
    }
    if(obj.type==='voice-udp-assist'&&lane==='voice')ws.voiceUDP?.assist();
    if(obj.type==='voice-pressure'&&lane==='voice'){
     if(now-(group.voicePressureAt||0)>=700){
      group.voicePressureAt=now;group.voicePressureUntil=now+5000;ws.voiceUDP?.pressure();
     }
    }
    if(obj.type==='music-udp-repair'&&lane==='music'&&ws.musicUDP&&sender.role!=='robot'&&!sender.deaf&&!(sender.media_locks&2)){
     const allowed=new Map();
     ws.musicUDP.repair(obj,meta=>{
      const key=meta.peer+':'+meta.epoch;if(allowed.has(key))return allowed.get(key);
      const robot=receiverPolicyQuery.get(meta.peer),generation=this.mediaPeers.get(meta.peer)?.musicGeneration;
      const valid=robot?.role==='robot'&&robot.room_id===peer.room_id&&robot.voice_group===peer.voice_group&&!(robot.media_locks&17)&&(!generation||!generation.paused&&generation.epoch===meta.epoch);
      allowed.set(key,valid);return valid;
     });
    }
    if(obj.type==='music-variants'&&lane==='main'&&obj.version===1){ws.musicVariants=group.musicVariants=true;ws.musicGenerations=sender.role==='robot'&&obj.generations===1;refreshMusicProfiles()}
    if(obj.type==='live-variants'&&lane==='main'&&obj.version===1&&Array.isArray(obj.tracks)&&obj.tracks.length<=2&&obj.tracks.every(stream=>liveStreams.includes(stream))){
     ws.liveVariants=true;ws.liveTracks=[...new Set(obj.tracks)];refreshLiveProfiles();
    }
    if(obj.type==='music-quality'&&lane==='main'&&Object.hasOwn(MUSIC_QUALITIES,obj.value)){group.listenQuality=obj.value;ws.send(JSON.stringify({type:'music-quality',value:obj.value,active:listenerQuality(group),supported:true,mode:'selected',networkLevel:listenerNetworkHealth(group)}),{compress:false});for(const candidate of this.clients)if(candidate.peer.room_id===peer.room_id)candidate.musicDemand=null}
    if(obj.type==='ping'){ws.send(JSON.stringify({type:'pong',time:obj.time}));if(Number.isFinite(obj.rtt)&&obj.rtt>=0&&obj.rtt<60000)this.db.prepare('UPDATE peers SET latency=? WHERE id=?').run(Math.round(obj.rtt),peer.id)}
    if(obj.type==='playback-health'&&['main','music'].includes(lane)&&Number.isInteger(obj.level)&&obj.level>=0&&obj.level<=3&&now-(ws.lastHealthReport||0)>=900){ws.lastHealthReport=now;ws.playbackHealth={level:obj.level,at:now}}
    if(obj.type==='routes'&&Array.isArray(obj.direct)){const next=new Set((groupLocked()?[]:obj.direct).filter(id=>typeof id==='string'&&id!==peer.id&&groupTargetQuery.get(id,peer.room_id,peer.voice_group,Date.now()-65000)));for(const id of ws.directPeers)if(!next.has(id))for(const sender of this.clients)if(sender.peer.id===id&&sender.mediaLane==='main'&&sender.peer.room_id===peer.room_id&&sender.peer.voice_group===peer.voice_group&&sender.readyState===1)sender.send(JSON.stringify({type:'keyframe'}));ws.directPeers=next;}
    const view=obj.type==='signal'&&liveViewRequest(obj.data);
    if(obj.type==='signal'&&obj.target!==peer.id&&(view||!groupLocked()&&(obj.data?.description||obj.data?.candidate||obj.data?.restartIce===true))){
     const now=Date.now();if(now-(ws.controlSecond||0)>1000){ws.controlSecond=now;ws.controlCount=0}
     if(++ws.controlCount<100&&groupTargetQuery.get(String(obj.target||''),peer.room_id,peer.voice_group,now-65000)){
      const target=this.mediaPeers.get(obj.target)?.main;
      if(view&&lane==='main'){
       group.liveViews||=new Map();
       const key=obj.target+':'+view.stream;
       if(group.liveViews.size>=512&&!group.liveViews.has(key))group.liveViews.delete(group.liveViews.keys().next().value);
       group.liveViews.set(key,view.quality);
       target?.refreshLiveProfiles?.();
      }
      if(target?.readyState===1&&target.peer.room_id===peer.room_id&&target.peer.voice_group===peer.voice_group)target.send(JSON.stringify({type:'signal',from:peer.id,data:obj.data}));
      else this.db.prepare("INSERT INTO events(room_id,user_id,peer_id,target,type,data,created) VALUES(?,?,?,?,'signal',?,?)").run(peer.room_id,peer.user_id,peer.id,obj.target,JSON.stringify(obj.data),now);
     }
    }
   }catch{}return}

   const now=Date.now();
   const header=mediaPacket(raw,peer.id);if(!header||!validMusicVariant(header,sender)||header.musicQuality&&!group.musicVariants||blockedStream(sender.media_locks,header.stream)||sender.role==='robot'&&header.kind==='audio'&&(sender.media_locks&17))return;
   if(header.liveQuality!==undefined&&(header.kind!=='video'||!group.main?.liveVariants||!validLiveQuality(header.stream,header.liveQuality)))return;
   if(sender.role==='robot'&&header.kind==='audio'&&group.musicGeneration&&(group.musicGeneration.paused||header.epoch!==group.musicGeneration.epoch))return;
   if(lane==='music')return;
   if(lane!=='main'&&header.kind!=='audio'||lane==='voice'&&(header.stream!=='mic'||sender.role==='robot'))return;
   const robotAudio=header.kind==='audio'&&sender.role==='robot';
   const speech=header.kind==='audio'&&header.stream==='mic'&&sender.role!=='robot';
   if(speech&&lane==='voice'&&ws.voiceUDP&&!ws.voiceUDP.acceptVoice(header))return;
   const music=robotAudio||header.kind==='audio'&&header.stream==='music';
   const musicLimit=music?musicQueueBytes((header.musicBitrate||128000)/8+16000,.85):0;
   const legacyFeedback=robotAudio&&!group.musicVariants&&now-(ws.lastMusicFeedback||0)>=1000&&ws.bufferedAmount<16000;
   let legacyLevel=3,legacyRecipients=0;
   let controlled;
   for(const [receiverID,receivers] of peersInRoom){
    const other=speech&&receivers.voice?.readyState===1?receivers.voice:robotAudio&&receivers.music?.readyState===1?receivers.music:header.kind==='audio'&&receivers.audio?.readyState===1?receivers.audio:receivers.main;
    if(!other||receiverID===peer.id||other.readyState!==WebSocket.OPEN||other.peer.room_id!==peer.room_id||other.peer.voice_group!==peer.voice_group)continue;
    if(receivers.main?.directPeers?.has(peer.id)&&!(controlled??=groupLocked()))continue;
    // One current policy read per eligible person, instead of once per socket in every room.
    const receiver=receiverPolicyQuery.get(receiverID);if(!receiver||receiver.role==='robot'||receiver.room_id!==peer.room_id||receiver.voice_group!==peer.voice_group)continue;
    if(header.kind==='audio'&&(receiver.deaf||(receiver.media_locks&2)))continue;
    if(speech&&other.voiceUDP?.sendVoice(raw,header))continue;
    const queued=other.bufferedAmount;
    // A legacy single-tier encoder may adapt only when every listener has
    // actual backpressure. RTT and playback reports never throttle the source.
    if(legacyFeedback){
     legacyRecipients++;
     const level=queued>16000||receivers.voice?.bufferedAmount>4096?3:queued>8000?2:queued>3000?1:0;
     legacyLevel=Math.min(legacyLevel,level);
    }
    const queueLimit=header.kind==='video'?((receivers.music?.bufferedAmount||0)>12000?24576:64000):speech?VOICE_QUEUE_BYTES:music?musicLimit:other.mediaLane==='audio'?32000:128000;
    if(robotAudio&&other.musicUDP){
     if(!header.musicQuality||chooseMusicPacket(receivers,peer.id,header))other.musicUDP.send(raw,header,queued,queueLimit);
     continue;
    }
    const keyframe=header.kind==='video'?peer.id+':'+header.stream+':'+(header.liveQuality||''):null;
    if(keyframe&&this.voiceNeedsHeadroom(receivers)){
     if(header.type!=='key'||raw.length>24000||now<(receivers.lastProtectedFrame||0)+950){other.keyWait.add(keyframe);continue}
     receivers.lastProtectedFrame=now;
    }
    if(queued>queueLimit){if(keyframe)other.keyWait.add(keyframe);continue}
    if(header.musicQuality&&!chooseMusicPacket(receivers,peer.id,header))continue;
    if(keyframe&&other.keyWait.has(keyframe)){if(header.type!=='key')continue;other.keyWait.delete(keyframe)}
    if(header.liveQuality&&!chooseLivePacket(receivers,peer.id,header,group.main.liveProfiles?.[header.stream]))continue;
    other.send(raw,{binary:true,compress:false});
   }
   if(legacyFeedback){ws.lastMusicFeedback=now;ws.send(JSON.stringify({type:'music-network',level:legacyRecipients?legacyLevel:0}),{compress:false})}
  };
  ws.on('message',(raw,binary)=>{
   if(binary){
    const now=Date.now(),elapsed=Math.max(0,now-ws.lastSecond)/1000;
    ws.lastSecond=now;
    ws.packetCount=Math.max(0,ws.packetCount-elapsed*(group.musicVariants?460:260))+1;
    ws.bytes=Math.max(0,ws.bytes-elapsed*4000000)+raw.length;
    if(ws.packetCount>(group.musicVariants?920:520)||ws.bytes>8000000){ws.close(1008,'发送速率过高');return}
    if(ws.voiceUDP?.mergeVoice(raw))return;
   }
   receiveMedia(raw,binary);
  });
  ws.on('close',code=>{ws.voiceUDP?.close();ws.musicUDP?.close();this.clients.delete(ws);if(group[lane]===ws){
   delete group[lane];
   if(lane==='main'){
    const closeSideLanes=()=>{
     group.mainGrace=null;
     for(const name of ['audio','voice','music'])group[name]?.close(1012,'主连接重连');
    };
    if(code===1000||code>=4001||this.closed)closeSideLanes();
    else if(group.audio||group.voice||group.music){group.mainGrace=setTimeout(closeSideLanes,20000);group.mainGrace.unref()}
   }
   if(!group.main&&!group.audio&&!group.voice&&!group.music){
    clearTimeout(group.mainGrace);
    this.mediaPeers.delete(peer.id);
    if(this.mediaRooms){
     peersInRoom.delete(peer.id);
     if(!peersInRoom.size)this.mediaRooms.delete(peer.room_id);
    }
   }
  }if(![...this.clients].some(c=>c.peer.id===peer.id)&&!this.closed){
    clearTimeout(this.departures.get(peer.id));
    const timer=setTimeout(()=>{
     this.departures.delete(peer.id);
     try{const removed=this.db.prepare('DELETE FROM peers WHERE id=? AND user_id=? AND seen<=?').run(peer.id,peer.user_id,Date.now()-65000);if(removed.changes)this.broadcastPresence()}catch{}
    },66000);timer.unref();this.departures.set(peer.id,timer);
   }});
  if(lane==='main'){
   ws.send(JSON.stringify({type:'lanes',audio:true,voice:true,music:true,musicVariants:1}));
   this.broadcastPresence();
  }
  if(peer.voiceUDP&&(lane==='voice'||lane==='music')){
   const live=()=>group[lane]===ws&&ws.readyState===WebSocket.OPEN;
   const udp=peer.voiceUDP.attach({peer:peer.id,lane,live,compact:peer.compactVoice,repairVoice:peer.repairVoice,receive:raw=>receiveMedia(raw,true)});
   if(udp){
    if(lane==='voice')ws.voiceUDP=udp;
    else ws.musicUDP=new RobotMusicSender(udp,()=>(group.voice?.bufferedAmount||0)<VOICE_PRESSURE_BYTES,
     (packet,repair)=>{if(live()&&(!repair||ws.bufferedAmount<64000))ws.send(packet,{binary:true,compress:false})});
    ws.send(JSON.stringify({...udp.offer,port:peer.voiceUDPPort}),{compress:false});
   }
  }
  if(lane==='voice'){
   const pressureTimer=setInterval(()=>{
    if(ws.readyState===WebSocket.OPEN&&ws.bufferedAmount<VOICE_PRESSURE_BYTES&&this.voiceNeedsHeadroom(group))ws.send('{"type":"voice-pressure"}',{compress:false});
   },1000);
   pressureTimer.unref();ws.once('close',()=>clearInterval(pressureTimer));
  }
 }
 async proxyMedia(local,url){
  this.proxyClients.add(local);local.mediaRoute={url,target:this.target};let upstream;local.once('close',(code,reason)=>{this.proxyClients.delete(local);if(upstream?.readyState===WebSocket.OPEN)upstream.close(code===1000?1000:1001,reason.toString().slice(0,80));else upstream?.terminate()});
  local.on('error',()=>upstream?.close());
  try{
   let target=this.target;
   const localProxy=!target;
   const route=new URL(url,'https://tongpin.local'),lane=route.searchParams.get('lane')||'main';
   if(!target){
    if(this.stoppedByUser)throw Error('房主已停止服务');
    const mapping=this.roomPorts.config(route.searchParams.get('room'));
    if(!mapping)await this.startHost();
    else if(!this.roomPorts.listeners.has(mapping.port))throw Error('频道本机监听未启动');
    target={address:'127.0.0.1',port:mapping?.port||this.port,fp:this.fp,agent:pinnedAgent(this.fp)};
   }
   const useUDP=(lane==='voice'||lane==='music')&&target.transport!=='tunnel';
   route.searchParams.delete('voiceUdp');route.searchParams.delete('voiceUdpLocal');route.searchParams.delete('voiceUdpFormat');
   if(useUDP){
    route.searchParams.set('voiceUdp','1');
    if(lane==='voice')route.searchParams.set('voiceUdpFormat','4');
    if(localProxy)route.searchParams.set('voiceUdpLocal','1');
   }
   if(lane==='main'&&this.target===target&&!this.remoteAuth){
    const user=await localUser(this);
    if(!user||this.target!==target)throw Error('频道身份或连接已变化');
    await ensureRemote(this,user);
   }
   if(local.readyState!==WebSocket.OPEN)return;
   const hostname=target.address.includes(':')?'['+target.address+']':target.address,cookie=this.cookie();
   upstream=new WebSocket('wss://'+hostname+':'+target.port+route.pathname+route.search,{agent:target.agent,headers:{Cookie:cookie},perMessageDeflate:false,handshakeTimeout:12000,maxPayload:2*1024*1024});
   const ready=mediaReadyQueue();let upFlow,downFlow,mediaUDP,musicOrder,pressureUntil=0;
   const invalidateSession=()=>{if(lane==='main'&&this.target===target&&this.cookie()===cookie)this.remoteAuth=null};
   let probeTimer,pendingPing,lastProbe=0,resumeUntil=0;
   const probeInterval=lane==='main'?2500:3000;
   const probe=()=>{
    if(upstream.readyState!==WebSocket.OPEN)return;
    const now=performance.now();
    if(lastProbe&&now-lastProbe>probeInterval+1500)resumeUntil=now+probeInterval;
    lastProbe=now;
    if(pendingPing){
     // Give the native receive queue a chance to drain after a UI or system stall.
     if(now>=resumeUntil&&now-pendingPing.at>=15000)upstream.terminate();
     return;
    }
    pendingPing={bytes:randomBytes(8),at:now};upstream.ping(pendingPing.bytes);
   };
   upstream.on('pong',bytes=>{
    if(!pendingPing||!bytes.equals(pendingPing.bytes))return;
    const rtt=Math.round(performance.now()-pendingPing.at);pendingPing=null;
    if(lane==='main'&&local.readyState===WebSocket.OPEN&&local.bufferedAmount<16000)local.send(JSON.stringify({type:'proxy-rtt',rtt}),{compress:false});
   });
   upstream.on('unexpected-response',(_request,response)=>{
    if(response.statusCode===401)invalidateSession();
    response.resume();upstream.terminate();
   });
   const feedback=queued=>{if(local.readyState===1&&local.bufferedAmount<16000)local.send(JSON.stringify({type:'proxy-flow',lane,queued:Math.max(queued,performance.now()<pressureUntil?VOICE_PRESSURE_BYTES+1:0)}),{compress:false})};
   local.on('message',(data,binary)=>{
    if(upstream.readyState===WebSocket.OPEN){if(!binary||!mediaUDP?.send(data))upFlow?.send(data,binary)}
    else if(!ready.push(data,binary))local.close(1013,'连接初始化数据过多，正在重新连接');
   });
   upstream.on('open',()=>{
    upstream._socket?.setNoDelay(true);local._socket?.setNoDelay(true);
    upFlow=mediaForwarder({source:local,target:upstream,lane,onQueue:feedback,onKey:()=>{if(local.readyState===1)local.send(JSON.stringify({type:'keyframe'}))}});
    downFlow=mediaForwarder({source:upstream,target:local,lane});
    for(const [data,binary]of ready.drain())upFlow.send(data,binary);
    if(lane==='main'&&local.readyState===1)local.send(JSON.stringify({type:'keyframe'}));
    probe();probeTimer=setInterval(probe,probeInterval);probeTimer.unref();
   });
   upstream.on('message',(data,binary)=>{
    if(binary&&(musicOrder?.receive(data)||lane==='voice'&&mediaUDP?.receiveTCP(data)))return;
    if(useUDP&&!binary&&data.length<=512)try{
     const message=JSON.parse(data);
     if(musicOrder&&message.type==='music-control'&&message.action==='pause')musicOrder.pause();
     if(message.type===lane+'-udp-offer'){
      if(mediaUDP||local.readyState!==WebSocket.OPEN)return;
      const udpPort=message.port??target.port;
      if(!Number.isInteger(udpPort)||!validPort(udpPort))return;
      const deliver=raw=>{if(local.bufferedAmount<96000)downFlow?.send(raw,true)};
      if(lane==='music'&&!musicOrder)musicOrder=new RobotMusicReceiver(deliver,request=>{
       if(upstream.readyState===WebSocket.OPEN&&upstream.bufferedAmount<32000)upstream.send(JSON.stringify({type:'music-udp-repair',...request}),{compress:false});
      });
      mediaUDP=connectMediaUDP(message,upstream._socket?.remoteAddress,udpPort,route.searchParams.get('peer'),{
       lane,receive:lane==='voice'?deliver:packet=>musicOrder.receive(packet,true),pressure:()=>{if(lane==='voice')pressureUntil=performance.now()+1800},
       assist:()=>{if(upstream.readyState===WebSocket.OPEN&&upstream.bufferedAmount<VOICE_PRESSURE_BYTES)upstream.send('{"type":"voice-udp-assist"}',{compress:false})},
       status:(active,mode,notifyRemote,reserve)=>{
        if(lane==='voice'&&local.readyState===WebSocket.OPEN)local.send(JSON.stringify({type:'proxy-voice-udp',active,mode,reserve}),{compress:false});
        if(notifyRemote&&upstream.readyState===WebSocket.OPEN)upstream.send('{"type":"media-udp-fallback"}',{compress:false});
       },
      });
      return;
     }
    }catch{}
    downFlow?.send(data,binary);
   });
   const dispose=()=>{clearInterval(probeTimer);mediaUDP?.close();musicOrder?.close();upFlow?.close();downFlow?.close()};upstream.once('close',dispose);local.once('close',dispose);
   upstream.on('close',(code,reason)=>{
    if(local.readyState===WebSocket.OPEN&&[1006,1012,4004].includes(code))invalidateSession();
    local.close(code>=4000?code:1012,code>=4000?reason.toString():'服务器连接已断开');
   });
   upstream.on('error',()=>{if(local.readyState===WebSocket.OPEN)invalidateSession();local.close(1012,'无法连接房主')});
  }catch{local.close(1011,'媒体连接失败')}
 }
 async close(){if(this.closed)return;this.closed=true;this.localChannelChat.close();this.fileSources.close();this.channelArchives.close();await this.stopP2POrigins();this.attachmentViewers.close();this.captionFeeds?.close();this.watchRelay.close();this.watchControls.close();this.watchSources.close();await this.watchMedia.close();await this.mainService?.close();await Promise.race([this.friends.close(),sleep(1500)]);await this.robots.close();this.savedChannels?.close();await Promise.race([Promise.allSettled([...this.proxyClients].map(async ws=>{try{const route=ws.mediaRoute;if(!route)return;const url=new URL(route.url,'https://tongpin.local'),body=JSON.stringify({room:url.searchParams.get('room'),peer:url.searchParams.get('peer')});if(route.target)await this.remoteRequest(route.target,'/api/room/leave',{method:'POST',body:Buffer.from(body),cookie:this.jars.get(route.target.fp)||''});else await this.core('POST','/api/room/leave',body,this.jars.get('local')||'')}catch{}})),sleep(1800)]);for(const timer of this.departures.values())clearTimeout(timer);this.departures.clear();clearTimeout(this.lifecycleQuitTimer);for(const ws of this.lifecycleClients)ws.terminate();this.captureBridge.close();this.musicCapture.stop();this.screenAudioCapture.stop();await this.maintenance.close();await this.files.close();this.disconnectProxies();await this.stopHost();this.gateway?.closeAllConnections();if(this.gateway)await new Promise(r=>this.gateway.close(r));this.db.close()}
}




