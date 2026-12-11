import {randomUUID} from 'node:crypto';
import {blockedStream} from './media-security.mjs';

const streams=new Set(['screen','camera']);
const maxFrame=64*1024,bytesPerSecond=150000,inactiveAfter=3500;
const epochPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function mediaWire(header,bytes){
 const body=Buffer.from(JSON.stringify(header)),prefix=Buffer.alloc(4);
 prefix.writeUInt32BE(body.length);
 return Buffer.concat([prefix,body,bytes]);
}

export class RobotVideo{
 constructor(robots){
  this.robots=robots;this.s=robots.s;
  this.receiver=this.s.db.prepare('SELECT p.deaf,m.media_locks,m.role FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id WHERE p.id=? AND p.room_id=? AND p.voice_group=? AND p.seen>?');
 }
 canPublish(live,stream){
  if(!streams.has(stream)||!live.p.permissions?.[stream]||!this.robots.policy.allow(live,stream)||this.robots.live.get(live.room+':'+live.id)!==live)return false;
  const member=this.s.db.prepare("SELECT media_locks FROM members WHERE room_id=? AND user_id=? AND role='robot'").get(live.channel,live.user);
  return !!member&&!blockedStream(member.media_locks,stream);
 }
 setPresence(live,kind,on){
  const column=kind==='screen'?'sharing':'camera';
  this.s.db.prepare(`UPDATE peers SET ${column}=? WHERE id=? AND room_id=? AND voice_group=?`).run(on?1:0,live.peer,live.channel,live.group);
  this.s.broadcastPresence();
 }
 publish(live,{kind,width,height,data}={}){
  if(!this.canPublish(live,kind))throw Error('频道没有授权此机器人的画面权限');
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>1920||height>1080||
     typeof data!=='string'||data.length>Math.ceil(maxFrame/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('机器人画面格式或大小无效');
  const bytes=Buffer.from(data,'base64');
  if(bytes.length<4||bytes.length>maxFrame||bytes.toString('base64')!==data)throw Error('机器人画面数据无效');
  const key=(bytes[0]&1)===0;
  if(key&&(bytes.length<10||bytes[3]!==0x9d||bytes[4]!==0x01||bytes[5]!==0x2a||
   (bytes.readUInt16LE(6)&0x3fff)!==width||(bytes.readUInt16LE(8)&0x3fff)!==height))throw Error('VP8 关键帧尺寸无效');
  const now=performance.now();
  const active=live.video??=new Map();
  const old=active.get(kind);
  if(!key&&(!old||old.width!==width||old.height!==height||now-old.keyAt>1600))return{sent:false,needsKey:true};
  const budget=live.videoBudget??={bytes:maxFrame*2,at:now};
  budget.bytes=Math.min(maxFrame*2,budget.bytes+(now-budget.at)*bytesPerSecond/1000);budget.at=now;
  if(old&&now-old.at<80||budget.bytes<bytes.length)return{sent:false,needsKey:!old||now-old.keyAt>1000};
  budget.bytes-=bytes.length;
  const resized=!old||old.width!==width||old.height!==height;
  const state=resized?{width,height,epoch:randomUUID(),keyAt:now,at:now,ready:new WeakSet()}:old;
  state.at=now;if(key)state.keyAt=now;active.set(kind,state);
  if(!old)this.setPresence(live,kind,true);
  const packet=mediaWire({peer:live.peer,epoch:state.epoch,stream:kind,kind:'video',type:key?'key':'delta',
   timestamp:Math.floor(now*1000),duration:83000,config:{codec:'vp8',codedWidth:width,codedHeight:height}},bytes);
  let needsKey=false;
  for(const group of this.s.mediaPeers?.values()||[]){
   const main=group.main,peer=main?.peer;
   if(main?.readyState!==1||!peer||peer.id===live.peer||peer.room_id!==live.channel||peer.voice_group!==live.group||peer.role==='robot')continue;
   const socket=main;
   if(socket.bufferedAmount>42000||this.s.voiceNeedsHeadroom(group)){
    state.ready.delete(socket);needsKey=true;continue;
   }
   if(!key&&!state.ready.has(socket)){needsKey=true;continue;}
   if(key)state.ready.add(socket);
   socket.send(packet,{binary:true,compress:false});
  }
  return{sent:true,needsKey:needsKey||now-state.keyAt>1000};
 }
 publishSound(live,{epoch,sequence,data}){
  const screen=live.video?.get('screen');
  if(!screen||!live.managedService||!live.p.permissions.screenAudio||!this.robots.policy.allow(live,'screenAudio')||!this.canPublish(live,'screen'))return;
  if(typeof epoch!=='string'||!epochPattern.test(epoch)||!Number.isInteger(sequence)||sequence<0||sequence>0xffffffff||
     typeof data!=='string'||data.length>1700||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return;
  const bytes=Buffer.from(data,'base64');
  if(!bytes.length||bytes.length>1275||bytes.toString('base64')!==data)return;
  const now=performance.now(),budget=live.screenAudioBudget??={at:now,frames:20};
  budget.frames=Math.min(20,budget.frames+(now-budget.at)/20);budget.at=now;
  if(budget.frames<1)return;
  const previous=screen.audio;
  if(previous?.epoch===epoch&&sequence<=previous.sequence)return;
  screen.audio={epoch,sequence};budget.frames--;
  const packet=mediaWire({peer:live.peer,epoch,stream:'system',kind:'audio',type:'key',
   timestamp:sequence*20000,duration:20000,config:{codec:'opus',sampleRate:48000,numberOfChannels:2}},bytes);
  const cutoff=Date.now()-65000;
  for(const group of this.s.mediaPeers.values()){
   const peer=group.main?.peer;
   if(!peer||peer.id===live.peer||peer.room_id!==live.channel||peer.voice_group!==live.group||peer.role==='robot')continue;
   const socket=group.audio?.readyState===1?group.audio:group.main;
   if(socket.readyState!==1||socket.bufferedAmount>12000||this.s.voiceNeedsHeadroom(group))continue;
   const member=this.receiver.get(peer.id,live.channel,live.group,cutoff);
   if(!member||member.deaf||member.role==='robot'||member.media_locks&2)continue;
   socket.send(packet,{binary:true,compress:false});
  }
 }
 stop(live,kind){
  if(kind!==undefined&&!streams.has(kind))throw Error('未知的机器人视频通道');
  for(const stream of kind?[kind]:streams)if(live.video?.delete(stream))this.setPresence(live,stream,false);
  return{ok:true};
 }
 maintain(live){
  for(const [kind,entry] of live.video||[])if(performance.now()-entry.at>inactiveAfter||!this.canPublish(live,kind))this.stop(live,kind);
 }
}
