import {ManagedServices} from './managed-services.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';import{existsSync,readFileSync,writeFileSync,mkdirSync,renameSync}from'node:fs';import{WebSocket}from'ws';import{noLinks}from'./storage-location.mjs';import{MusicPcmPipe}from'./music-pcm-pipe.mjs';
// Generic, opt-in loopback connector. The host never loads or executes extension code.
export class PluginConnectorHost{
 // The room index reserves the single audio slot. Routes also include non-audio services.
 constructor(robots){this.robots=robots;this.s=robots.s;this.bound=new Map();this.routes=new Map();this.links=new Map();this.binding=new WeakMap();this.lastMembers=0;this.managed=new ManagedServices(this);this.managedConfigs=new Map();this.closed=false}
 file(owner,id){return noLinks(this.s.dataDir,path.join(this.s.dataDir,'plugin-connectors',owner,id+'.dpapi'))}
 isPaired(owner,id){return this.managedConfigs.has(owner+':'+id)||existsSync(this.file(owner,id))}
 async configure(live,code){if(typeof code!=='string'||!/^TPX1-[A-Za-z0-9_-]{40,800}$/.test(code))throw Error('请填写本机扩展显示的完整配对码');let value;try{value=JSON.parse(Buffer.from(code.slice(5),'base64url'))}catch{throw Error('配对码无效')}if(!Number.isInteger(value.port)||value.port<1||value.port>65535||!/^[a-f0-9]{64}$/.test(value.token))throw Error('配对码无效');const response=await fetch('http://127.0.0.1:'+value.port+'/health',{headers:{'X-Tongpin-Connector':value.token},signal:AbortSignal.timeout(4000),redirect:'error'});const healthReader=response.body.getReader();let healthBytes=0,healthChunks=[];try{for(;;){const v=await healthReader.read();if(v.done)break;healthBytes+=v.value.length;if(healthBytes>4096)throw Error('配对响应过大');healthChunks.push(v.value)}}finally{healthReader.cancel().catch(()=>{})}const health=JSON.parse(Buffer.concat(healthChunks));if(!response.ok||health.protocol!=='tongpin-connector-v1')throw Error('不是兼容的本机扩展');const file=this.file(live.owner,live.id);mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file+'.tmp',this.s.vault.transform('protect',JSON.stringify({port:value.port,token:value.token})));renameSync(file+'.tmp',file);const key=live.owner+':'+live.id,link=this.links.get(key);link?.ws.close();this.links.delete(key);return{paired:true,restartRequired:true}}
 async start(owner,id){
  const key=owner+':'+id;
  if(!this.isPaired(owner,id))throw Error('请在插件控制台配对本机扩展，然后重新添加机器人');
  const config=this.managedConfigs.get(key)||JSON.parse(this.s.vault.transform('unprotect',readFileSync(this.file(owner,id),'utf8'))),previous=this.links.get(key);
  if(previous&&previous.ws.readyState<2&&previous.config.port===config.port&&previous.config.token===config.token)return previous.ready;
  previous?.ws.close();
  const link={config,key};this.links.set(key,link);
  link.ready=new Promise((resolve,reject)=>{
   const ws=link.ws=new WebSocket('ws://127.0.0.1:'+config.port+'/events',{headers:{'X-Tongpin-Connector':config.token},maxPayload:1048576,perMessageDeflate:false,handshakeTimeout:5000});
   ws.once('open',()=>resolve(link));ws.on('error',()=>reject(Error('无法连接已配对的本机扩展，请先启动它')));
   ws.on('message',(bytes,binary)=>{
    if(this.links.get(key)!==link)return;
    try{
     if(binary){
      if(bytes.length<3)return;
      const length=bytes.readUInt16BE(0);if(length>100||bytes.length<length+2)return;
      const live=this.routes.get(key+':'+bytes.toString('utf8',2,length+2));
      if(live)this.message({type:'pcm',room:live.room,bytes:bytes.subarray(length+2)},live);
     }else if(bytes.length<=524288){
      const message=JSON.parse(bytes),live=this.routes.get(key+':'+message.room);
      if(live)this.message({...message,room:live.room},live);
     }
    }catch{}
   });
   ws.once('close',()=>{
    reject(Error('本机扩展连接已断开'));
    if(this.links.get(key)!==link)return;
    this.links.delete(key);
    // Keep the room binding and the PCM socket while the event link reconnects.
    // A temporary failure must not take down the encoder or remove the robot.
    for(const live of this.routes.values())if(live.connectorLink===link){live.connectorLink=null;live.nextConnectorSync=0}
   });
  });
  try{return await link.ready}catch(e){if(this.links.get(key)===link)this.links.delete(key);link.ws.close();throw e}
 }
 routeKey(live){return live.owner+':'+live.id+':'+(live.wireRoom||live.room)}
 audioConflict(live,room){
  const existing=this.bound.get(room);
  return !!(live.p.permissions.audio&&existing&&existing!==live);
 }
 activeLink(live){const link=live.connectorLink;return link?.ws.readyState===1&&this.links.get(link.key)===link&&this.routes.get(this.routeKey(live))===live?link:null}
 assertLive(live){
  if(this.closed||this.robots.live.get(live.room+':'+live.id)!==live||live.plugin?.closed)throw Error('机器人已移出频道');
  if(!live.p.permissions.connector)throw Error('插件未声明本机服务权限');
  if(!this.robots.policy.allow(live,'connector'))throw Error('此机器人的本机扩展权限已关闭');
 }
 async rpc(link,live,method,data){const r=await fetch('http://127.0.0.1:'+link.config.port+'/rpc',{method:'POST',headers:{'Content-Type':'application/json','X-Tongpin-Connector':link.config.token},body:JSON.stringify({method,data:{...data,room:live.wireRoom||live.room}}),signal:AbortSignal.timeout(method==='members'?4000:23000),redirect:'error'});const reader=r.body.getReader();let size=0,chunks=[];try{for(;;){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>3200000)throw Error('本机扩展响应过大');chunks.push(v.value)}}finally{reader.cancel().catch(()=>{})}const value=JSON.parse(Buffer.concat(chunks));if(!r.ok)throw Object.assign(Error(String(value.error||'本机扩展操作失败').slice(0,500)),{status:r.status});return value}
 async request(method,data,live,prepare=value=>value){
  if(!live||data.room!==live.room)throw Error('插件本机扩展未绑定');
  const dispatch=()=>{
   this.assertLive(live);
   if(data.room!==live.room)throw Error('机器人已移动到其他房间');
   const link=this.activeLink(live);if(!link)throw Error('本机扩展正在重连，请稍后重试');
   return this.rpc(link,live,method,prepare(data));
  };
  await this.bind(live);
  const link=this.activeLink(live);
  try{return await dispatch()}catch(error){
   // These replies are returned before the operation reaches the plugin.
   // A transport failure may occur after dispatch, so never replay that call.
   if(error.status!==400||!['频道尚未绑定','频道机器人未连接'].includes(error.message))throw error;
   if(live.connectorLink===link)live.connectorLink=null;
   await this.bind(live);
   return dispatch();
  }
 }
 async bind(live){
  this.assertLive(live);
  if(this.activeLink(live))return{connected:true};
  if(this.binding.has(live))return this.binding.get(live);
  const job=this.bindConnection(live);this.binding.set(live,job);
  try{return await job}finally{this.binding.delete(live)}
 }
 async bindConnection(live){
  const key=live.owner+':'+live.id,room=live.room;
  if(this.audioConflict(live,room))throw Error('此频道已有一个音频扩展连接');
  if(this.managed.supports(live)){
   live.managedService=live.id;
   const config=await this.managed.start(live,text=>{if(this.robots.live.get(live.room+':'+live.id)===live)live.error=text});
   this.assertLive(live);this.managedConfigs.set(key,config);
  }else if(live.p.panel?.webRoot)throw Error('请导入含网页和服务文件的完整插件');
  const link=await this.start(live.owner,live.id);
  this.assertLive(live);
  if(live.room!==room)throw Error('目标房间的扩展连接已变化');
  if(this.audioConflict(live,room))throw Error('此频道已有一个音频扩展连接');
  live.wireRoom??=room;
  const route=this.routeKey(live),previous=this.routes.get(route);
  if(previous&&previous!==live)throw Error('目标房间的扩展连接已变化');
  live.connectorKey=key;
  if(live.p.permissions.audio)this.bound.set(room,live);
  this.routes.set(route,live);
  try{
   await this.rpc(link,live,'attach',{name:live.p.name,members:this.members(live)});
   this.assertLive(live);
   if(this.links.get(key)!==link||link.ws.readyState!==1)throw Error('本机扩展连接已断开');
   live.connectorLink=link;live.external=!!live.p.permissions.audio;live.deadline=Date.now()+120000;
   live.startupError=live.error='';
   if(live.externalSocket?.readyState===1)this.audioReady(live,!live.pcmPipe?.pressured);
   return{connected:true};
  }catch(error){
   if(!previous&&!live.connectorDetaching){
    if(this.bound.get(live.room)===live)this.bound.delete(live.room);
    if(this.routes.get(route)===live)this.routes.delete(route);
   }
   throw error;
  }
 }
 members(live){return this.s.db.prepare("SELECT u.id,u.name,CASE WHEN r.owner=u.id THEN 'owner' ELSE m.role END role,p.mic FROM peers p JOIN rooms r ON r.id=p.room_id JOIN users u ON u.id=p.user_id JOIN members m ON m.user_id=p.user_id AND m.room_id=p.room_id WHERE p.room_id=? AND p.voice_group=? AND m.role!='robot' AND p.seen>?").all(live.channel,live.group,Date.now()-65000)}
 relocate(live,previous){
  if(this.routes.get(this.routeKey(live))!==live)return;
  if(this.bound.get(previous)===live){
   this.bound.delete(previous);
   this.bound.set(live.room,live);
  }
  this.updateMembers(live);
 }
 updateMembers(live){
  if(live.memberSync||Date.now()<(live.nextConnectorSync||0))return;
  const members=this.members(live);
  // Give the operator time to follow the robot into a vacant room.
  if(!members.length&&Date.now()-(live.movedAt||0)<12000)return;
  live.memberSync=this.request('members',{room:live.room,members},live).then(result=>{
   live.connectorFailures=0;live.nextConnectorSync=0;
   if(result?.leaveRoom===true&&live.managedService&&this.activeLink(live))return this.robots.complete(live);
  }).catch(()=>{
   live.connectorFailures=Math.min(3,(live.connectorFailures||0)+1);
   live.nextConnectorSync=Date.now()+1000*2**live.connectorFailures;
  }).finally(()=>{live.memberSync=null});
 }
 async command(live,event,authorize){
  const check=()=>{
   this.assertLive(live);
   if(live.p.permissions.audio&&!this.robots.policy.allow(live,'audio'))throw Error('此机器人已关闭音频权限');
  };
  check();await this.request('command',{room:live.room,event},live,data=>{check();return {...data,event:authorize?authorize():data.event}});
 }
 audioReady(live,ready){
  if(!ready){live.pcmPipe?.close();live.pcmPipe=null}
  this.sendAudioReady(live,ready);
 }
 sendAudioReady(live,ready){
  if(!live.p.permissions.audio)return;
  const link=this.activeLink(live);if(!link)return;
  if(live.audioReadyLink!==link){live.audioReadyLink=link;live.audioReadyTail=null}
  live.audioReadyTail=(live.audioReadyTail||Promise.resolve()).then(()=>{
   if(this.activeLink(live)===link)return this.rpc(link,live,'audioReady',{ready});
  }).catch(()=>{});
 }
 async playback(live,data,authorize){const check=payload=>{if(!live.p.permissions.audio||!this.robots.policy.allow(live,'audio')||!this.robots.policy.allow(live,'connector'))throw Error('此机器人已关闭音频权限');authorize?.();return payload};const value=await this.request('playback',check({room:live.room,...data}),live,check);this.message({type:'state',room:live.room,status:value},live);return live.centerState}
 async stop(live){const link=this.activeLink(live);if(link)await this.rpc(link,live,'stop',{})}
 async detach(live){
  const key=live.owner+':'+live.id,room=live.room,route=this.routeKey(live);
  live.connectorDetaching=true;
  if(this.routes.get(route)===live){
   await this.binding.get(live)?.catch(()=>{});
   const link=this.links.get(key);
   const config=this.managedConfigs.get(key);
   if(config||link?.ws.readyState===1)await this.rpc(config?{config}:link,live,'detach',{}).catch(()=>{});
   if(this.bound.get(room)===live)this.bound.delete(room);
   if(this.routes.get(route)===live)this.routes.delete(route);
  }
  live.connectorLink=null;live.externalSocket?.close();live.pcmPipe?.close();
  if([...this.routes.values()].some(v=>v.connectorKey===key)||[...this.robots.live.values()].some(v=>v.owner===live.owner&&v.id===live.id&&this.binding.has(v)))return;
  this.links.get(key)?.ws.close();this.links.delete(key);
  if(live.managedService){this.managedConfigs.delete(key);await this.managed.stop(live.owner,live.managedService)}
 }
 tick(){if(Date.now()-this.lastMembers<2000)return;this.lastMembers=Date.now();for(const live of this.routes.values())this.updateMembers(live)}
 message(m,live=this.bound.get(m?.room)){if(!m||typeof m!=='object'||!live||this.robots.live.get(live.room+':'+live.id)!==live)return;
  if(m.type==='pcm'){if(!live.p.permissions.audio)return;if((!this.robots.policy.allow(live,'audio')||!this.robots.policy.allow(live,'connector')))return;const socket=live.externalSocket;if(socket?.readyState===1){if(!live.pcmPipe)live.pcmPipe=new MusicPcmPipe(socket,blocked=>{if(live.externalSocket===socket)this.sendAudioReady(live,!blocked)});live.pcmPipe.push(m.bytes)}return}
  if(m.type==='chat'){this.robots.say(live,String(m.text||'').slice(0,2000));return}
  if(m.type==='video-frame'||m.type==='video-stop'||m.type==='screen-audio'){
   if(!live.p.permissions.connector||!this.robots.policy.allow(live,'connector'))return;
   if(m.type==='video-frame')this.robots.video.publish(live,m);
   else if(m.type==='screen-audio')this.robots.video.publishSound(live,m);
   else this.robots.video.stop(live,m.kind);
   return;
  }
  if(m.type==='profile'){const name=typeof m.name==='string'?m.name.slice(0,24):null;if(name)this.s.db.prepare('UPDATE users SET name=? WHERE id=?').run(name,live.user);if(typeof m.avatar==='string'&&m.avatar.length<280000&&/^[A-Za-z0-9+/]*={0,2}$/.test(m.avatar)){const b=Buffer.from(m.avatar,'base64'),mime=b[0]===0xff&&b[1]===0xd8?'image/jpeg':b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png':b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'image/webp':null;if(mime||!m.avatar)this.s.db.prepare('UPDATE users SET avatar=? WHERE id=?').run(m.avatar?'data:'+mime+';base64,'+m.avatar:'',live.user);}this.s.broadcastPresence();return}
  if(!live.p.permissions.audio)return;
  if(m.type==='pcm-control'){
   if(!['reset','pause','resume'].includes(m.action))return;
   const sender=this.s.mediaPeers?.get(live.peer),generation=sender?.main?.musicGenerations?{epoch:randomUUID(),revision:live.musicRevision=(live.musicRevision||0)+1}:null;
   if(generation)sender.musicGeneration={...generation,paused:m.action==='pause'};
   const notice=JSON.stringify({type:'music-control',peer:live.peer,action:m.action,...generation});
   for(const group of this.s.mediaPeers?.values()||[]){
    if(group.main?.peer?.room_id!==live.channel||group.main.peer.voice_group!==live.group)continue;
    // The control lane does not wait for the music backlog. The duplicate on
    // the ordered music lane keeps older receivers compatible.
    if(generation&&group.main.readyState===1)group.main.send(notice,{compress:false});
    if(group.music?.readyState===1)group.music.send(notice,{compress:false});
   }
   live.pcmPipe?.clear();
   if(live.externalSocket?.readyState===1)live.externalSocket.send(JSON.stringify({type:'control',action:m.action,...generation}),{compress:false});
   return;
  }
  if(m.type==='state'){const p=m.status;if((!this.robots.policy.allow(live,'audio')||!this.robots.policy.allow(live,'connector'))){if(p?.playing)void this.stop(live).catch(()=>{});const changed=!!live.current||live.playing;live.current=null;live.playing=false;live.centerState={playing:false,paused:false,queue:[],queueSize:0};if(changed)this.robots.status(live);return}if(!p||typeof p!=='object')return;const old=live.centerState,track=p.currentSong?{id:String(p.currentSong.id||'').slice(0,160),platform:String(p.currentSong.platform||'').slice(0,20),title:String(p.currentSong.title||p.currentSong.name||'').slice(0,180),artist:String(p.currentSong.artist||'').slice(0,120),duration:Math.max(0,Number(p.effectiveDuration||p.currentSong.duration)||0)}:null;live.centerState={queueEditing:!!p.queueEditing,playMode:p.playMode,playing:!!p.playing,paused:!!p.paused,buffering:!!p.buffering,track,elapsed:Math.max(0,Number(p.elapsed)||0),volume:Number(p.volume)||0,queueSize:Number(p.queueTotal??p.queueSize)||0,title:track?.title||'',trackVersion:String(p.trackVersion||''),queueVersion:String(p.queueVersion||''),currentIndex:Number(p.currentIndex??-1),canPrevious:p.canPrevious!==false,queue:(p.queue||[]).slice(0,200).map((t,i)=>({index:i,id:String(t.id||'').slice(0,160),platform:String(t.platform||'').slice(0,20),title:String(t.title||'').slice(0,180),artist:String(t.artist||'').slice(0,120),duration:Math.max(0,Number(t.duration)||0)})),updatedAt:Date.now(),sampledAt:Number(p.sampledAt)||Date.now()};const title=track?.title||'',changed=live.playing!==!!p.playing||live.current?.title!==title;live.playing=!!p.playing;live.queue=[];live.current=p.playing?{title,external:true}:null;if(changed)this.robots.status(live)}

 }
 async close(){this.closed=true;for(const live of this.routes.values()){live.externalSocket?.close();live.pcmPipe?.close()}for(const link of this.links.values())link.ws.close();this.links.clear();this.bound.clear();this.routes.clear();this.managedConfigs.clear();await this.managed.close()}
}
