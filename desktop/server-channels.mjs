import {AsyncLocalStorage} from 'node:async_hooks';
import {inviteLinks} from './service.mjs';
import {probeEndpoint} from './network.mjs';
import {pinnedAgent} from './service.mjs';
import {VoiceDiagnostics} from './voice-diagnostic.mjs';
const fail=(message,status=409)=>Object.assign(Error(message),{status});
const port=v=>Number.isInteger(Number(v))&&Number(v)>0&&Number(v)<=65535;
const udpPort=config=>config.udpPort??config.port;
const externalUDPPort=config=>config.externalUDPPort??config.externalPort;
export class ServerChannels {
 constructor(controller){
  this.c=controller;this.s=controller.service;this.context=new AsyncLocalStorage();this.listeners=new Map();this.errors=new Map();this.queue=Promise.resolve();this.closed=false;
  this.voiceDiagnostics=new VoiceDiagnostics(this.s.hostWss,pinnedAgent);this.diagnostics=new Map();
  this.s.db.exec(`
   CREATE TABLE IF NOT EXISTS server_channel_ports(room_id TEXT PRIMARY KEY,port INTEGER NOT NULL UNIQUE,external_port INTEGER NOT NULL UNIQUE,address TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS server_channel_udp_ports(
    room_id TEXT PRIMARY KEY REFERENCES server_channel_ports(room_id) ON DELETE CASCADE,
    port INTEGER CHECK (port BETWEEN 1 AND 65535),
    external_port INTEGER CHECK (external_port BETWEEN 1 AND 65535)
   );
  `);
 }
 exclusive(fn){const next=this.queue.catch(()=>{}).then(fn);this.queue=next;return next}
 configuration(id){return this.s.db.prepare(`SELECT p.room_id,p.port,p.external_port externalPort,p.address,u.port udpPort,u.external_port externalUDPPort
  FROM server_channel_ports p LEFT JOIN server_channel_udp_ports u ON u.room_id=p.room_id WHERE p.room_id=?`).get(id)}
 validate(data,id){
  if(!port(data.port)||!port(data.externalPort))throw fail('频道本机端口和外部端口需要是 1–65535 的整数',400);
  if([data.udpPort,data.externalUDPPort].some(value=>value!=null&&(!Number.isInteger(value)||!port(value))))throw fail('请输入 1–65535 之间的 UDP 端口',400);
  const address=String(data.address||'').trim();if(address.length>253||/[\s\/@?#\\]/.test(address))throw fail('入口只填写 IP 或域名，不含协议、路径或端口',400);
  if(address){let u;try{u=new URL('http://'+(address.includes(':')&&!address.startsWith('[')?'['+address+']':address))}catch{throw fail('频道映射入口格式无效',400)}if(u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)throw fail('频道入口中不要包含端口',400)}
  const value={port:Number(data.port),externalPort:Number(data.externalPort),address:address.replace(/^\[|\]$/g,''),udpPort:data.udpPort==null?null:Number(data.udpPort),externalUDPPort:data.externalUDPPort==null?null:Number(data.externalUDPPort)},main=this.c.main.settings;
  if(value.externalPort===Number(main.externalPort)&&value.port!==Number(main.port))
   throw fail('共用主服务的外部 TCP 端口时，本机 TCP 端口也必须相同');
  if(this.s.db.prepare('SELECT 1 FROM server_channel_ports WHERE room_id<>? AND (port=? OR external_port=?)').get(id||'',value.port,value.externalPort))throw fail('这个本机端口或外部端口已被其他频道使用，请选择不同端口');
  if(this.s.db.prepare(`SELECT 1 FROM server_channel_ports p LEFT JOIN server_channel_udp_ports u ON u.room_id=p.room_id
   WHERE p.room_id<>? AND COALESCE(u.external_port,p.external_port)=? AND COALESCE(u.port,p.port)<>? LIMIT 1`).get(id||'',externalUDPPort(value),udpPort(value)))throw fail('此 UDP 外部端口已映射到另一个本机端口');
  return value;
 }
 validateMain(value){
  if(this.s.db.prepare('SELECT 1 FROM server_channel_ports WHERE external_port=? AND port<>?').get(value.externalPort,value.port))
   throw fail('共用频道的外部 TCP 端口时，本机 TCP 端口也必须相同');
 }
 suggested(){let value=port(this.s.port)?Number(this.s.port):3781;const main=this.c.main.settings;for(;value<=65535;value++)if(value!==Number(main.port)&&value!==Number(main.externalPort)&&!this.s.db.prepare('SELECT 1 FROM server_channel_ports WHERE port=? OR external_port=?').get(value,value))return value;throw fail('没有可用的建议端口，请手动指定')}
 sync(){this.s.hostServer=this.listeners.values().next().value||null}
 async open(id,config){
  const lease=await this.s.acquireMediaUDP(udpPort(config));
  const listener={channelRoom:id,channelPorts:config,voiceUDP:lease.media,releaseVoiceUDP:lease.release};
  try{
   const entry=await this.c.listeners.attach(config.port,'channel',{
    sockets:new Set(),
    request:(req,res)=>this.context.run({room:id},()=>this.s.hostRequest(req,res,listener)),
    upgrade:(req,socket,head)=>{
     if(req.url==='/voice-check'){this.voiceDiagnostics.upgrade(listener,req,socket,head);return;}
     void this.context.run({room:id},()=>this.s.authorizeSocket(req,socket,head,listener));
    },
   });
   listener.address=()=>entry.server.address();
   listener.close=async()=>{listener.releaseVoiceUDP();await entry.close();};
   return listener;
  }catch(error){
   lease.release();
   throw fail(error.code==='EADDRINUSE'?'TCP '+config.port+' 已被其他程序占用，原有频道设置保持不变':
    error.code==='EACCES'?'TCP '+config.port+' 无法启用，请检查保留端口或换一个端口':'频道监听失败：'+error.message);
  }
 }
 async configure(id,data){return this.exclusive(()=>this.apply(id,data))}
 async apply(id,data){
  if(this.closed||this.s.closed)throw fail('服务端正在关闭',503);
  const room=this.s.db.prepare('SELECT * FROM rooms WHERE id=?').get(id);if(!room)throw fail('频道不存在',404);
  const oldConfig=this.configuration(id),value=this.validate({...oldConfig,...data},id),old=this.listeners.get(id);
  let replacement,udpLease;
  try{
   if(room.status==='active'&&!this.c.activationPending&&this.c.channelsEnabled){
    if(!old||oldConfig.port!==value.port)replacement=await this.open(id,value);
    else if(udpPort(oldConfig)!==udpPort(value))udpLease=await this.s.acquireMediaUDP(udpPort(value));
   }
   this.save(id,value);
   if(replacement){
    this.listeners.set(id,replacement);this.sync();await old?.close();
   }else if(old){
    old.channelPorts=value;
    if(udpLease){
     old.releaseVoiceUDP();
     old.voiceUDP=udpLease.media;old.releaseVoiceUDP=udpLease.release;udpLease=null;
    }
    if(udpPort(oldConfig)!==udpPort(value)||externalUDPPort(oldConfig)!==externalUDPPort(value)){
     for(const ws of this.s.clients)if(ws.peer.listener===old&&['voice','music'].includes(ws.peer.lane))ws.close(1012,'频道 UDP 端口已更新');
    }
   }
   this.errors.delete(id);return this.describe(room);
  }catch(e){
   udpLease?.release();
   if(replacement&&this.listeners.get(id)!==replacement)await replacement.close();
   throw e;
  }
 }
 save(id,value){
  const db=this.s.db;
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare('INSERT INTO server_channel_ports VALUES(?,?,?,?) ON CONFLICT(room_id) DO UPDATE SET port=excluded.port,external_port=excluded.external_port,address=excluded.address').run(id,value.port,value.externalPort,value.address);
   if(value.udpPort==null&&value.externalUDPPort==null)db.prepare('DELETE FROM server_channel_udp_ports WHERE room_id=?').run(id);
   else db.prepare('INSERT INTO server_channel_udp_ports VALUES(?,?,?) ON CONFLICT(room_id) DO UPDATE SET port=excluded.port,external_port=excluded.external_port').run(id,value.udpPort,value.externalUDPPort);
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 async startAll(){return this.exclusive(()=>this.restore())}
 async restore(){
  if(this.closed||this.s.closed||this.c.activationPending||!this.c.channelsEnabled)return;
  for(const room of this.s.db.prepare('SELECT * FROM rooms ORDER BY created,id').all()){
   let config=this.configuration(room.id);if(!config){const suggested=this.suggested();config={port:suggested,externalPort:suggested,address:this.s.settings.address||''};if(!this.s.db.prepare('SELECT 1 FROM server_channel_ports').get()&&port(this.s.settings.externalPort)&&Number(this.s.settings.externalPort)!==Number(this.c.main.settings.externalPort))config.externalPort=Number(this.s.settings.externalPort);this.s.db.prepare('INSERT INTO server_channel_ports VALUES(?,?,?,?)').run(room.id,config.port,config.externalPort,config.address)}
   if(room.status==='active'&&!this.listeners.has(room.id))try{const value=this.validate(config,room.id);this.listeners.set(room.id,await this.open(room.id,value));this.errors.delete(room.id)}catch(e){this.errors.set(room.id,e.message)}
  }this.sync();return this.c.status();
 }
 async stop(id){const old=this.listeners.get(id);this.listeners.delete(id);this.sync();await old?.close()}
 async close(){this.closed=true;await this.queue.catch(()=>{});for(const id of [...this.listeners.keys()])await this.stop(id)}
 describe(room){
  const count=this.s.db.prepare('SELECT (SELECT COUNT(*) FROM members WHERE room_id=?) member_count,(SELECT COUNT(*) FROM peers WHERE room_id=? AND seen>?) online').get(room.id,room.id,Date.now()-65000);
  const listener=this.listeners.get(room.id);
  return {...room,...this.configuration(room.id),...count,listening:!!listener,listenerError:this.errors.get(room.id)||'',voiceUDP:!!listener?.voiceUDP?.online,voiceUDPError:listener?.voiceUDP?.error||''};
 }
 entry(room,scope='public',address){
  const config=this.configuration(room.id);if(!config||!this.listeners.has(room.id))throw fail('频道监听尚未运行，请检查该频道的端口');
  if(scope==='lan'){if(address&&!this.s.localAddresses().concat('127.0.0.1').includes(address))throw fail('请选择服务器当前的局域网或虚拟网卡地址',400);return{address:address||this.s.localAddresses()[0]||'127.0.0.1',port:config.port,fp:this.s.fp,code:room.code}}
  if(!config.address)throw fail('这个频道尚未填写映射入口，可先分享局域网频道码',400);return{address:config.address,port:config.externalPort,fp:this.s.fp,code:room.code};
 }
 async invite(code,scope='public',address){await this.s.identity();const room=this.s.db.prepare('SELECT * FROM rooms WHERE code=?').get(String(code).toUpperCase());if(!room)throw fail('频道不存在',404);if(room.status!=='active')throw fail('频道已停止',410);const entry=this.entry(room,scope,address);return{...this.s.info(),...inviteLinks(entry,scope==='lan'?'L':'S'),invite:entry}}
 currentEntry(){const id=this.context.getStore()?.room,room=id&&this.s.db.prepare('SELECT * FROM rooms WHERE id=?').get(id);if(!room)return null;try{return this.entry(room)}catch{return null}}
 currentVoiceUDP(){return this.listeners.get(this.context.getStore()?.room)?.voiceUDP}
 async diagnose(id){
  if(this.diagnostics.has(id))return this.diagnostics.get(id);
  if(this.diagnostics.size>=3)throw fail('正在检测其他频道，请稍后再试',429);
  const pending=this.probeChannel(id);this.diagnostics.set(id,pending);
  try{return await pending}finally{this.diagnostics.delete(id)}
 }
 async probeChannel(id){
  const config=this.configuration(id);
  if(!config)throw fail('频道不存在',404);
  await this.s.identity();
  const listener=this.listeners.get(id),bound=listener?.address()?.address||this.s.listenHost;
  const address=bound==='0.0.0.0'?'127.0.0.1':bound==='::'?'::1':bound;
  const targets=[{name:'频道本机监听',address,port:config.port,udp:udpPort(config),fp:this.s.fp}];
  if(config.address)targets.push({name:'频道映射入口',address:config.address,port:config.externalPort,udp:externalUDPPort(config),fp:this.s.fp});
  const checks=await Promise.all(targets.map(async target=>{
   const [endpoint,voice]=await Promise.all([probeEndpoint(target,pinnedAgent),this.voiceDiagnostics.check(listener,target,target.udp)]);
   return {...endpoint,name:target.name,voice:{...voice,udpPort:target.udp}};
  }));
  const routes={udp:0,mixed:0,tcp:0};
  for(const group of this.s.mediaPeers?.values()||[]){
   const voice=group.voice;
   if(voice?.readyState===1&&voice.peer.listener===listener&&voice.peer.room_id===id)routes[voice.voiceUDP?.route()||'tcp']++;
  }
  return {checks,routes,ok:checks.every(c=>c.ok),message:'检测由服务器发起；外部入口还需要朋友从外网验证。'};
 }
}
