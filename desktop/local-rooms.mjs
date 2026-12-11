import {localUser} from './accounts.mjs';

const validPort=value=>Number.isInteger(value)&&value>=1&&value<=65535;
const mappedPorts='p.port,p.external_port externalPort,p.udp_port udpPort,p.external_udp_port externalUDPPort';

export class LocalRoomPorts {
 constructor(service){this.s=service;this.listeners=new Map();this.udpListeners=new Map();this.queue=Promise.resolve()}
 run(operation){
  const result=this.queue.catch(()=>{}).then(operation);
  this.queue=result;
  return result;
 }
 config(room){return this.s.db.prepare('SELECT '+mappedPorts+' FROM local_channel_ports p WHERE room_id=?').get(room||'')}
 mappingForListener(listener){
  const port=listener?.address()?.port;
  if(port&&this.listeners.get(port)===listener){
   const mappings=this.s.db.prepare("SELECT DISTINCT "+mappedPorts+" FROM local_channel_ports p JOIN rooms r ON r.id=p.room_id WHERE p.port=? AND r.status='active' LIMIT 2").all(port);
   if(mappings.length===1)return mappings[0];
  }
 }
 voiceUDP(listener,mapping){
  return mapping?this.udpListeners.get(mapping.udpPort??mapping.port)?.media:listener?.voiceUDP;
 }
 wrongListener(room,listener){
  const mapping=listener&&this.config(room);
  return !!mapping&&listener!==this.listeners.get(mapping.port);
 }
 async listen(port){
  if(this.s.closed)throw Error('声栖正在关闭');
  const existing=this.listeners.get(port);
  if(existing)return existing;
  const listener=await this.s.listenHostServer(port);
  this.listeners.set(listener.address().port,listener);
  return listener;
 }
 async listenMapping(mapping){
  await this.listen(mapping.port);
  const udpPort=mapping.udpPort??mapping.port;
  if(!this.udpListeners.has(udpPort))this.udpListeners.set(udpPort,await this.s.acquireMediaUDP(udpPort));
 }
 async listenDefault(port){
  const listener=await this.listen(port);
  if(!listener.releaseVoiceUDP){
   const lease=await this.s.acquireMediaUDP(listener.address().port);
   listener.voiceUDP=lease.media;listener.releaseVoiceUDP=lease.release;
  }
  return listener;
 }
 releaseDefault(listener){
  listener.releaseVoiceUDP?.();
  listener.releaseVoiceUDP=null;listener.voiceUDP=null;
 }
 async release(port){
  const listener=this.listeners.get(port);
  if(!listener||listener===this.s.hostServer||this.s.db.prepare("SELECT 1 FROM local_channel_ports p JOIN rooms r ON r.id=p.room_id WHERE p.port=? AND r.status='active' LIMIT 1").get(port))return;
  this.listeners.delete(port);
  await this.s.retireHostServer(listener);
 }
 async releaseMapping(mapping){
  const {port}=mapping,udpPort=mapping.udpPort??port,lease=this.udpListeners.get(udpPort);
  if(lease&&!this.s.db.prepare("SELECT 1 FROM local_channel_ports p JOIN rooms r ON r.id=p.room_id WHERE COALESCE(p.udp_port,p.port)=? AND r.status='active' LIMIT 1").get(udpPort)){
   this.udpListeners.delete(udpPort);
   lease.release();
  }
  await this.release(port);
 }
 create(input,execute){return this.run(async()=>{
  const port=input?.port,externalPort=input?.externalPort??port,udpPort=input?.udpPort??null,externalUDPPort=input?.externalUDPPort??null;
  if(!validPort(port)||!validPort(externalPort))throw Object.assign(Error('请输入 1–65535 之间的 TCP 端口'),{status:400});
  if(!validPort(udpPort??port)||!validPort(externalUDPPort??externalPort))throw Object.assign(Error('请输入 1–65535 之间的 UDP 端口'),{status:400});
  const conflict=this.s.db.prepare('SELECT 1 FROM local_channel_ports WHERE external_port=? AND port<>? LIMIT 1').get(externalPort,port);
  if(conflict)throw Object.assign(Error('此 TCP 外部端口已映射到另一个本机端口'),{status:409});
  const udpConflict=this.s.db.prepare('SELECT 1 FROM local_channel_ports WHERE COALESCE(external_udp_port,external_port)=? AND COALESCE(udp_port,port)<>? LIMIT 1').get(externalUDPPort??externalPort,udpPort??port);
  if(udpConflict)throw Object.assign(Error('此 UDP 外部端口已映射到另一个本机端口'),{status:409});
  const mapping={port,externalPort,udpPort,externalUDPPort};
  try{
   await this.listenMapping(mapping);
   const result=await execute(mapping);
   if(result.status===200)this.s.stoppedByUser=false;
   return result;
  }finally{await this.releaseMapping(mapping)}
 })}
 action(action,room,user,execute){return this.run(async()=>{
  const mapping=this.config(room);
  if(!mapping)return execute();
  const channel=this.s.db.prepare('SELECT owner,status FROM rooms WHERE id=?').get(room);
  const start=action==='enter'&&channel?.status==='active'||action==='resume'&&channel?.owner===user;
  try{
   if(start)await this.listenMapping(mapping);
   const result=await execute();
   if(start&&result.status===200)this.s.stoppedByUser=false;
   return result;
  }finally{await this.releaseMapping(mapping)}
 })}
 restore(){return this.run(async()=>{
  if(this.s.closed||this.s.stoppedByUser)return;
  for(const mapping of this.s.db.prepare("SELECT DISTINCT "+mappedPorts+" FROM local_channel_ports p JOIN rooms r ON r.id=p.room_id WHERE r.status='active'").all()){
   try{await this.listenMapping(mapping)}catch{}
  }
 })}
 stop(){return this.run(async()=>{
  const listeners=[...this.listeners.values()];this.listeners.clear();this.s.hostServer=null;
  for(const lease of this.udpListeners.values())lease.release();
  this.udpListeners.clear();
  await Promise.all(listeners.map(listener=>this.s.retireHostServer(listener)));
 })}
 entry(room,scope,address){
  const config=this.config(room.id);if(!config)return null;
  const lan=scope==='lan';
  if(lan&&address&&!this.s.localAddresses().concat('127.0.0.1').includes(address))throw Error('请选择当前服务器网卡上的地址');
  const host=lan?(address||this.s.localAddresses()[0]||'127.0.0.1'):this.s.settings.address;
  if(!host)throw Error('先填写公网 IP 或域名；同一网络的朋友可以使用局域网邀请');
  return {address:host,port:lan?config.port:config.externalPort,fp:this.s.fp,code:room.code};
 }
}

// Listing and managing this computer must never change the active remote target.
export async function localRooms(data={}) {
 const user=await localUser(this);if(!user)return{user:null,rooms:[]};
 const action=data.action||'list';
 const routes={list:'rooms',pause:'room/pause',resume:'room/resume',delete:'room/delete',leave:'room/membership/leave',read:'room/mark-read'};
 if(!Object.hasOwn(routes,action))throw Error('本机频道操作无效');
 const id=String(data.room||''),mapping=this.roomPorts.config(id);
 const perform=()=>this.core(action==='list'?'GET':'POST','/api/'+routes[action],action==='list'?null:JSON.stringify({room:id}),this.jars.get('local')||'');
 const response=mapping&&['pause','resume','delete'].includes(action)?await this.roomPorts.action(action,id,user.id,perform):await perform();
 const value=await response.json();if(!response.ok)throw Error(value.error||'无法读取本机频道');
 if(action==='leave'&&!this.dedicated){const room=this.db.prepare('SELECT code,name FROM rooms WHERE id=?').get(id);if(room)this.inbox.departure(user.id,'',room.code,room.name,'left')}
 if(action==='resume'&&!mapping){
  await this.startHost();
  const room=this.db.prepare('SELECT network_mode FROM rooms WHERE id=?').get(id);
  if(room?.network_mode==='p2p'){
   const line=this.p2pLineForRoom(id);
   if(line)await this.prepareP2PLine(line);
  }
 }
 const active=action==='list'&&data.withStatus?value.rooms.filter(room=>room.status==='active'):[];
 const ownsP2P=!this.dedicated&&active.some(room=>room.owner===user.id&&room.network_mode==='p2p');
 const host=active.length?await this.localChannelStatus(ownsP2P):undefined;
 const p2p=ownsP2P?this.localP2PStatus(host):undefined;
 if(action==='list'){
  const checks=new Map();
  value.rooms=await Promise.all(value.rooms.map(async room=>{
   if(room.network_mode==='p2p'&&room.owner===user.id)return {...room,p2pLineId:this.p2pLineForRoom(room.id)?.id};
   const ports=this.roomPorts.config(room.id);
   if(!ports)return room;
   if(!data.withStatus||room.status!=='active')return {...room,hostMapping:ports};
   if(!checks.has(ports.port))checks.set(ports.port,this.localChannelStatus(false,ports.port));
   return {...room,hostMapping:ports,localAvailability:await checks.get(ports.port)};
  }));
 }
 return{...value,host,p2p,user:{id:user.id,name:user.name}};
}
