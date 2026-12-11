import {MEDIA_DATAGRAM_PAYLOAD} from './media-udp.mjs';

const SIGNATURE=0x54504d31, PARITY=0x54504631;
const HEADER=8, MAX_PENDING=64, MAX_REPAIR=40, CACHE_MS=1400;
const BLOCK=4, PARITY_HEADER=HEADER+BLOCK*2;
const REORDER_MS=90, REPAIR_WAIT_MS=735, STALE_MS=200;

function xor(target,source){for(let index=0;index<source.length;index++)target[index]^=source[index]}

// Only opted-in native clients see this envelope. The browser receives the
// same validated music frames as before, in sequence, from either transport.
export class RobotMusicSender {
 constructor(path,voiceHasHeadroom,tcp){
  this.path=path;this.voiceHasHeadroom=voiceHasHeadroom;this.tcp=tcp;this.next=1;
  this.recent=new Map();this.backoff=0;this.repairedAt=-Infinity;this.fallbackAt=-Infinity;this.cooldown=0;
  this.repairCredits=MAX_REPAIR;this.creditAt=performance.now();
  this.block=[];this.blockKey='';
 }
 send(raw,meta,queued,limit){
  if(this.next>0xffffffff||raw.length>16384)return;
  const now=performance.now();
  if(raw.length+PARITY_HEADER>MEDIA_DATAGRAM_PAYLOAD)this.backoff=Math.max(this.backoff,now+1500);
  const canUseUDP=now>=this.backoff&&this.voiceHasHeadroom()&&this.path.ready();
  if(!canUseUDP&&queued>limit)return;
  const packet=Buffer.allocUnsafe(HEADER+raw.length);
  packet.writeUInt32BE(SIGNATURE,0);packet.writeUInt32BE(this.next,4);raw.copy(packet,HEADER);
  if(canUseUDP&&this.path.sendMusic(packet)){
   const seq=this.next++;
   this.recent.set(seq,{packet,meta,at:now,repairs:0});
   if(this.recent.size>MAX_PENDING)this.recent.delete(this.recent.keys().next().value);
   this.sendParity(seq,meta,raw);
  }else{
   this.block=[];
   if(queued<=limit){this.next++;this.tcp(packet)}
  }
 }
 sendParity(seq,meta,raw){
  const key=meta.peer+':'+meta.epoch;
  if(key!==this.blockKey){this.block=[];this.blockKey=key}
  this.block.push(raw);
  if(this.block.length!==BLOCK)return;
  const body=Buffer.alloc(PARITY_HEADER+Math.max(...this.block.map(frame=>frame.length)));
  body.writeUInt32BE(PARITY,0);body.writeUInt32BE(seq-BLOCK+1,4);
  for(const [index,frame] of this.block.entries()){body.writeUInt16BE(frame.length,HEADER+index*2);xor(body.subarray(PARITY_HEADER),frame)}
  this.block=[];
  this.path.sendMusic(body);
 }
 repair({from,count,tcp=false,fallback=true},canReceive){
  if(!Number.isSafeInteger(from)||from<1||from>=this.next||!Number.isSafeInteger(count)||count<1||count>MAX_REPAIR)return;
  const now=performance.now();if(now-this.repairedAt<140)return;this.repairedAt=now;
  this.repairCredits=Math.min(MAX_REPAIR,this.repairCredits+(now-this.creditAt)*.016);this.creditAt=now;
  let repaired=false;
  for(let seq=from;seq<from+count&&this.repairCredits>=1;seq++){
   const item=this.recent.get(seq);
   if(!item||item.repairs>=2||now-item.at>CACHE_MS||!canReceive(item.meta))continue;
   if(tcp||!this.voiceHasHeadroom()||!this.path.sendMusic(item.packet))this.tcp(item.packet,true);
   item.repairs++;this.repairCredits--;repaired=true;
  }
  if(repaired&&tcp&&fallback!==false&&now>=this.backoff){
   this.cooldown=now-this.fallbackAt<15000?Math.min(12000,this.cooldown*2):2500;
   this.backoff=now+this.cooldown;this.fallbackAt=now;
  }
 }
 close(){this.block=[];this.recent.clear();this.path.close()}
}

export class RobotMusicReceiver {
 constructor(deliver,request){
  this.deliver=deliver;this.request=request;this.next=1;this.pending=new Map();
  this.received=new Map();this.parity=new Map();
  this.udpAt=-Infinity;this.requestAt=-Infinity;this.gapAt=null;this.attempted=0;
  this.timer=setInterval(()=>this.tick(),35);this.timer.unref();
 }
 receive(data,udp=false){
  if(data.length<=HEADER)return false;
  const signature=data.readUInt32BE(0);
  if(signature!==SIGNATURE&&!(udp&&signature===PARITY))return false;
  const seq=data.readUInt32BE(4);
  if(signature===PARITY){
   if(data.length>PARITY_HEADER&&seq+BLOCK>this.next&&seq<this.next+MAX_PENDING){
    this.parity.set(seq,data);this.recover(seq);this.drain();
   }
   return true;
  }
  if(seq<this.next||this.pending.has(seq))return true;
  if(udp)this.udpAt=performance.now();
  // A severely delayed stream must stay live and bounded. Old frames are
  // already late for its playback buffer when the window fills up.
  if(seq>=this.next+MAX_PENDING){
   this.pending.clear();this.received.clear();this.parity.clear();this.next=seq;this.gapAt=null;this.attempted=0;
  }
  this.add(seq,data.subarray(HEADER));
  for(let start=seq-BLOCK+1;start<=seq;start++)if(this.parity.has(start))this.recover(start);
  this.drain();return true;
 }
 add(seq,frame){
  this.received.set(seq,frame);if(this.received.size>MAX_PENDING)this.received.delete(this.received.keys().next().value);
  this.pending.set(seq,frame);
 }
 recover(start){
  const packet=this.parity.get(start),frames=Array.from({length:BLOCK},(_,index)=>this.received.get(start+index));
  const missing=frames.flatMap((frame,index)=>frame?[]:[index]);
  if(missing.length>1)return;
  this.parity.delete(start);
  if(!missing.length||start+missing[0]<this.next)return;
  const result=Buffer.from(packet.subarray(PARITY_HEADER)),length=packet.readUInt16BE(HEADER+2*missing[0]);
  if(length<7||length>result.length||frames.some(frame=>frame&&frame.length>result.length))return;
  for(const frame of frames)if(frame)xor(result,frame);
  this.add(start+missing[0],result.subarray(0,length));
 }
 drain(){
  const before=this.next;
  while(this.pending.has(this.next)){
   const audio=this.pending.get(this.next);this.pending.delete(this.next++);this.deliver(audio);
  }
  if(this.next!==before){this.gapAt=null;this.attempted=0}
  if(this.pending.size)this.gapAt??=performance.now();
  for(const seq of this.parity.keys())if(seq+BLOCK<=this.next)this.parity.delete(seq);
 }
 tick(){
  const now=performance.now();
  if(this.pending.size){
   const first=Math.min(...this.pending.keys()),age=now-this.gapAt;
   if(age>=REPAIR_WAIT_MS){this.next=first;this.drain();return}
   if(age>=REORDER_MS&&now-this.requestAt>=220){
    this.requestAt=now;
    const missing=first-this.next,attempt=++this.attempted;
    // Ask TCP to repair early. Reserve a temporary route change for a larger or persistent gap.
    this.request({from:this.next,count:Math.min(MAX_REPAIR,missing),tcp:attempt>=2||missing>=3,fallback:attempt>=3||missing>4});
   }
  }else if(now-this.udpAt>=STALE_MS&&now-this.udpAt<900&&now-this.requestAt>=330){
   // If an active track suddenly stops arriving, fetch the bounded missing
   // tail over the still-open music lane. The host only switches if it has sent those frames.
   this.requestAt=now;this.request({from:this.next,count:MAX_REPAIR,tcp:true});
  }
 }
 pause(){this.udpAt=-Infinity}
 close(){clearInterval(this.timer);this.pending.clear();this.received.clear();this.parity.clear()}
}
