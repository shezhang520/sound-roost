import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {createSocket} from 'node:dgram';
import {isIP} from 'node:net';
import {mediaPacket} from './media-security.mjs';

const PROBE=1, ACK=2, SPEECH=3, MUSIC=4;
const HEADER=21, TAG=16, MTU=1200, PROOF_BYTES=17, PROBE_ECHO_BYTES=21, WINDOW=512;
export const MEDIA_DATAGRAM_PAYLOAD=MTU-HEADER-TAG;
const PING_MS=360, VOICE_PING_MS=240, LEASE_MS=1800, VOICE_LEASE_MS=1250, COOKIE_MS=1250;
const VOICE_UDP=0, VOICE_BACKUP=1, VOICE_TCP=2, VOICE_RETRY_MS=8000;
const VOICE_ACK_STALLED_MS=450, VOICE_SPEECH_GAP_MS=120, VOICE_CHECK_MS=60;
const VOICE_ASSIST_MS=1080, VOICE_ASSIST_COOLDOWN_MS=1500;
const VOICE_REORDER_MS=80;
const REPAIR_REORDER_MS=315,VOICE_INGRESS_REORDER_MS=150;
const VOICE_SEND_HISTORY=2,VOICE_RECEIVE_HISTORY=3;
const emptyProof=Buffer.alloc(PROOF_BYTES);
const keyFormat=/^[a-f0-9]{64}$/;

// Each authenticated TLS lane delivers fresh, independent AES-GCM keys.
// No nonce is reused under a key, and even authenticated packets are replay-checked.
class MediaPackets {
 constructor(id,sendKey,receiveKey){
  this.id=Buffer.from(id,'hex');this.sendKey=sendKey;this.receiveKey=receiveKey;
  this.sent=0;this.highest=0;this.seen=new Uint32Array(WINDOW);
 }
 encode(type,payload){
  if(this.sent>=0xffffffff||payload.length+HEADER+TAG>MTU)return null;
  const header=Buffer.allocUnsafe(HEADER);this.id.copy(header);header.writeUInt32BE(++this.sent,16);header[20]=type;
  const cipher=createCipheriv('aes-256-gcm',this.sendKey,nonce(this.sent),{authTagLength:TAG});cipher.setAAD(header);
  return Buffer.concat([header,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
 }
 decode(packet,control,media,probeEcho=false){
  if(packet.length<HEADER+TAG||packet.length>MTU||!packet.subarray(0,16).equals(this.id))return null;
  const seq=packet.readUInt32BE(16),type=packet[20],length=packet.length-HEADER-TAG;
  if(!seq||seq+WINDOW<=this.highest||this.seen[seq%WINDOW]===seq)return null;
  const validProof=length===PROOF_BYTES||probeEcho&&length===PROBE_ECHO_BYTES;
  if(media&&type===media?length<7:type!==control||!validProof)return null;
  try{
   const decipher=createDecipheriv('aes-256-gcm',this.receiveKey,nonce(seq),{authTagLength:TAG});
   decipher.setAAD(packet.subarray(0,HEADER));decipher.setAuthTag(packet.subarray(-TAG));
   const payload=Buffer.concat([decipher.update(packet.subarray(HEADER,-TAG)),decipher.final()]);
   this.highest=Math.max(this.highest,seq);this.seen[seq%WINDOW]=seq;
   return{type,payload,seq};
  }catch{return null}
 }
}
function nonce(seq){const iv=Buffer.alloc(12);iv.writeUInt32BE(seq,8);return iv}
function ip(address){return address?.startsWith('::ffff:')&&isIP(address.slice(7))===4?address.slice(7):address}
function sameAddress(a,b){return a?.address===b.address&&a.port===b.port}
function speech(raw,expected){
 if(raw.length>MTU-HEADER-TAG-2||raw.length<7)return null;
 try{
  const id=expected??JSON.parse(raw.subarray(4,4+raw.readUInt32BE(0))).peer;
  const value=mediaPacket(raw,id);
  return value&&typeof id==='string'&&value.kind==='audio'&&value.stream==='mic'&&!value.musicQuality&&!value.liveQuality?value:null;
 }catch{return null}
}

// Compact only the UDP envelope. TCP and the decoder still receive the same
// Opus bytes and capture timestamps, so a redundant frame costs less airtime.
const speechHeader=47;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function writeSpeech(raw,meta){
 if(!uuid.test(meta.peer)||!uuid.test(meta.epoch)||!Number.isInteger(meta.duration))return null;
 const description=Buffer.from(meta.config.description||[]),data=raw.subarray(4+raw.readUInt32BE(0));
 if(!data.length||speechHeader+description.length+data.length+2>MEDIA_DATAGRAM_PAYLOAD)return null;
 const header=Buffer.allocUnsafe(speechHeader);
 Buffer.from(meta.peer.replaceAll('-',''),'hex').copy(header,0);
 Buffer.from(meta.epoch.replaceAll('-',''),'hex').copy(header,16);
 header.writeDoubleBE(meta.timestamp,32);header.writeUInt32BE(meta.duration,40);
 header[44]=meta.config.numberOfChannels+(meta.type==='delta'?4:0);
 header.writeUInt16BE(description.length,45);
 return Buffer.concat([header,description,data]);
}
function uuidAt(data,at){
 const value=data.toString('hex',at,at+16);
 return `${value.slice(0,8)}-${value.slice(8,12)}-${value.slice(12,16)}-${value.slice(16,20)}-${value.slice(20)}`;
}
function readSpeech(data,expected){
 if(data.length<=speechHeader)return null;
 const peer=uuidAt(data,0),timestamp=data.readDoubleBE(32),duration=data.readUInt32BE(40);
 const flags=data[44],length=data.readUInt16BE(45),offset=speechHeader+length;
 if((expected&&peer!==expected)||!Number.isSafeInteger(timestamp)||timestamp< -100000||duration>1000000||![1,2,5,6].includes(flags)||length>512||offset>=data.length)return null;
 const config={codec:'opus',sampleRate:48000,numberOfChannels:flags&3,...(length?{description:[...data.subarray(speechHeader,offset)]}:{})};
 const meta={peer,epoch:uuidAt(data,16),stream:'mic',kind:'audio',timestamp,duration,type:flags&4?'delta':'key',config};
 const header=Buffer.from(JSON.stringify(meta)),size=Buffer.allocUnsafe(4);
 size.writeUInt32BE(header.length);
 return {meta,raw:Buffer.concat([size,header,data.subarray(offset)])};
}

// Leave the newest three datagrams out of a sample so ordinary reordering can settle.
// Recovery carries fresh speech over both routes until enough real UDP data arrives.
class VoiceDelivery {
 constructor(packets){
  this.packets=packets;this.mode=VOICE_UDP;this.retryDelay=VOICE_RETRY_MS;this.lastSpeechAt=-Infinity;this.unstableUntil=0;this.resetSamples();
 }
 resetSamples(){this.sampled=0;this.sampleAt=-Infinity;this.bad=0;this.good=0}
 bridge(){if(this.mode===VOICE_UDP){this.mode=VOICE_BACKUP;this.resetSamples()}}
 receivedSpeech(now){
  const gap=now-this.lastSpeechAt;
  if(gap>VOICE_SPEECH_GAP_MS&&gap<950)this.unstableUntil=now+5000;
  this.lastSpeechAt=now;
 }
 observe(seq,now){
  if(this.mode===VOICE_TCP){
   if(now<this.retryAt)return;
   this.mode=VOICE_BACKUP;this.resetSamples();
  }
  if(now-this.sampleAt<280)return;
  this.sampleAt=now;
  const from=this.sampled+1,to=Math.max(0,seq-3),count=to-from+1;
  this.sampled=to;
  if(from<=1||count<8||from+WINDOW<=this.packets.highest){this.bad=this.good=0;return}
  let missing=0;
  for(let n=from;n<=to;n++)if(this.packets.seen[n%WINDOW]!==n)missing++;
  const bad=missing>=3&&missing/count>=.25;
  if(missing>=2&&missing/count>.12)this.unstableUntil=now+5000;
  this.bad=bad?this.bad+1:0;this.good=missing/count<=.12?this.good+1:0;
  if(this.mode===VOICE_UDP){if(bad)this.mode=VOICE_BACKUP;return}
  if(this.good>=3){this.mode=VOICE_UDP;this.retryDelay=VOICE_RETRY_MS;return}
  // Keep delivering partial UDP traffic; only back off when actual speech
  // has stopped reaching this direction for several samples.
  if(this.bad>=3&&now-this.lastSpeechAt>=900){
   this.mode=VOICE_TCP;this.retryAt=now+this.retryDelay;
   this.retryDelay=Math.min(this.retryDelay*2,32000);
  }
 }
}

// One small redundant frame repairs isolated loss without waiting for a retransmission.
class SpeechFrames {
 constructor(compact,onGap,repair=false){
  this.compact=compact;this.onGap=onGap;this.repair=repair;
  this.reorderTimeout=repair?REPAIR_REORDER_MS:VOICE_REORDER_MS;
  this.latest=new Map();this.previous=new Map();this.pending=new Map();
 }
 encode(raw,meta){
  const frame=this.compact?writeSpeech(raw,meta):raw;
  if(!frame||frame.length+2>MEDIA_DATAGRAM_PAYLOAD)return null;
  const now=performance.now(),last=this.previous.get(meta.peer);
  if(this.repair){
   const current={frame,meta,at:now};
   // V4 also sends the fresh frame over the TCP lane. Keep two recent UDP
   // repairs so simultaneous talkers and music have room on the same link.
   const history=last&&preceding(last[0].meta,meta)?last.filter(row=>now-row.at<195).slice(0,VOICE_SEND_HISTORY):[];
   this.previous.delete(meta.peer);this.previous.set(meta.peer,[current,...history]);
   if(this.previous.size>128)this.previous.delete(this.previous.keys().next().value);
   const parts=[];let length=0;
   for(const item of [current,...history]){
    if(length+2+item.frame.length>MEDIA_DATAGRAM_PAYLOAD)break;
    const size=Buffer.allocUnsafe(2);size.writeUInt16BE(item.frame.length);
    parts.push(size,item.frame);length+=2+item.frame.length;
   }
   return Buffer.concat(parts,length);
  }
  const redundant=last&&now-last.at<=70&&preceding(last.meta,meta)&&frame.length+last.frame.length+2<=MEDIA_DATAGRAM_PAYLOAD;
  this.previous.delete(meta.peer);this.previous.set(meta.peer,{frame,meta,at:now});
  if(this.previous.size>128)this.previous.delete(this.previous.keys().next().value);
  const size=Buffer.allocUnsafe(2);size.writeUInt16BE(frame.length);
  return redundant?Buffer.concat([size,frame,last.frame]):Buffer.concat([size,frame]);
 }
 decode(frame,expected){if(this.compact)return readSpeech(frame,expected);const meta=speech(frame,expected);return meta?{raw:frame,meta}:null}
 clear(){this.previous.clear();for(const queue of this.pending.values())clearTimeout(queue.timer);this.pending.clear()}
 output(key,raw,meta,receive){
  this.latest.delete(key);this.latest.set(key,{timestamp:meta.timestamp,duration:meta.duration});
  if(this.latest.size>256)this.latest.delete(this.latest.keys().next().value);
  receive(raw);
 }
 gap(previous,next){
  return previous&&next.timestamp-previous.timestamp>Math.max(10000,Math.min(60000,previous.duration||20000))+1000;
 }
 flush(key,expired=false){
  const queue=this.pending.get(key);if(!queue)return;
  const frames=[...queue.frames].sort(([a],[b])=>a-b);
  if(this.repair&&!expired&&!this.latest.has(key)&&frames[0]?.[0]>1000){
   if(!queue.timer){queue.timer=setTimeout(()=>this.flush(key,true),88);queue.timer.unref()}
   return;
  }
  for(const [stamp,{raw,meta}] of frames){
   const previous=this.latest.get(key);
   if(this.gap(previous,meta)){
    if(!expired){
     if(!queue.timer){queue.timer=setTimeout(()=>this.flush(key,true),this.reorderTimeout);queue.timer.unref()}
     return;
    }
    // A timestamp hole after reordering is a stronger signal than a high RTT.
    const gap=stamp-previous.timestamp;
    if(gap<=200000)this.onGap?.(performance.now());
   }
   queue.frames.delete(stamp);
   if(!previous||stamp>previous.timestamp)this.output(key,raw,meta,queue.receive);
  }
  clearTimeout(queue.timer);this.pending.delete(key);
 }
 deliver(payload,expected,receive){
  const length=payload.readUInt16BE(0);
  if(length+2>payload.length)return;
  const current=this.decode(payload.subarray(2,length+2),expected);
  if(!current)return;
  const {raw,meta}=current;
  const key=meta.peer+':'+meta.epoch,last=this.latest.get(key);
  if(last&&meta.timestamp<=last.timestamp)return;
  if(this.repair){
   const ordered=[current];
   let start=length+2,latest=meta;
   while(start+2<=payload.length&&ordered.length<=VOICE_RECEIVE_HISTORY){
    const bytes=payload.readUInt16BE(start);start+=2;
    if(!bytes||start+bytes>payload.length)break;
    const older=this.decode(payload.subarray(start,start+bytes),meta.peer);
    if(!older||!preceding(older.meta,latest)||last&&older.meta.timestamp<=last.timestamp)break;
    ordered.push(older);latest=older.meta;start+=bytes;
   }
   this.reorder(key,receive,ordered);
   return;
  }
  const backup=this.decode(payload.subarray(length+2),meta.peer),backupMeta=backup?.meta;
  const redundant=backupMeta&&preceding(backupMeta,meta)&&(!last||backupMeta.timestamp>last.timestamp);
  const queue=this.pending.get(key);
  if(!queue&&!this.gap(last,redundant?backupMeta:meta)&&(!redundant||!this.gap(backupMeta,meta))){
   if(redundant)this.output(key,backup.raw,backupMeta,receive);
   this.output(key,raw,meta,receive);return;
  }
  this.reorder(key,receive,redundant?[backup,current]:[current]);
 }
 reorder(key,receive,frames){
  let queue=this.pending.get(key);
  if(!queue){
   if(this.pending.size>=128)this.flush(this.pending.keys().next().value,true);
   queue={frames:new Map(),receive,timer:null};this.pending.set(key,queue);
  }
  for(const frame of frames)queue.frames.set(frame.meta.timestamp,frame);
  this.flush(key,queue.frames.size>=(this.repair?24:8));
 }
 // A TCP copy can complete an out-of-order UDP batch, and a late redundant
 // UDP copy then sees the same watermark as the TCP copy.
 mergeTCP(raw,expected,receive,interleaved=false){
  const meta=speech(raw,expected);
  if(!meta)return false;
  const key=meta.peer+':'+meta.epoch,last=this.latest.get(key);
  if(last&&meta.timestamp<=last.timestamp)return true;
  if(this.pending.has(key)||this.repair&&!last||(this.repair||interleaved)&&this.gap(last,meta))this.reorder(key,receive,[{raw,meta}]);
  else this.output(key,raw,meta,receive);
  return true;
 }
}
function preceding(older,newer){
 return older.peer===newer.peer&&older.epoch===newer.epoch&&newer.timestamp>older.timestamp&&newer.timestamp-older.timestamp<=60000;
}
function transmit(socket,packets,type,body,destination){
 if(!body||socket.getSendQueueCount()>(type===MUSIC?1:4))return false;
 const data=packets.encode(type,body);if(!data)return false;
 if(destination)socket.send(data,destination.port,destination.address,()=>{});
 else socket.send(data,()=>{});
 return true;
}

export async function listenMediaUDP(address,port,{windowsServerIO=false}={}){
 const socket=createSocket(isIP(address)===6?'udp6':'udp4'),paths=new Map(),secret=randomBytes(32);
 const service={online:false,error:'',attach,close};
 function close(){service.online=false;for(const state of paths.values())state.frames?.clear();paths.clear();try{socket.close()}catch{}}
 const failed=error=>{service.error=error.code||'UDP_ERROR';close()};
 socket.on('error',failed);
 await new Promise(resolve=>{
  socket.once('listening',resolve);socket.once('error',resolve);
  try{socket.bind({address,port,exclusive:true})}catch(error){failed(error);resolve()}
 });
 if(service.error)return service;
 if(windowsServerIO){
  // Keep burst capacity in Winsock. The existing short voice send queue still bounds playback delay.
  try{socket.setRecvBufferSize(1024*1024)}catch{}
  try{socket.setSendBufferSize(512*1024)}catch{}
 }
 service.online=true;
 const pathProof=(id,from,bucket)=>createHmac('sha256',secret).update(`${id}/${from.address}/${from.port}/${bucket}`).digest().subarray(0,16);
 socket.on('message',(packet,from)=>{
  if(packet.length<HEADER+TAG||packet.length>MTU)return;
  const id=packet.subarray(0,16).toString('hex'),path=paths.get(id);
  if(!path||!path.live())return;
  const now=performance.now(),isProbe=packet[20]===PROBE;
  if(!isProbe&&(!sameAddress(path.remote,from)||now>=path.until))return;
  // Bound crypto and callbacks per authenticated session, including on a busy LAN.
  const elapsed=Math.max(0,now-path.at);path.at=now;
  path.burst=Math.max(0,path.burst-elapsed*.12)+1;if(path.burst>160){path.burst=160;return}
  const value=path.packets.decode(packet,PROBE,path.frames?SPEECH:0,path.repairVoice);if(!value)return;
  if(value.type===SPEECH){path.voice.receivedSpeech(now);path.frames.deliver(value.payload,path.peer,path.receive);return}
  const flags=value.payload[0];
  if(value.seq<=path.lastProbeSeq||now-path.lastProbe<80||(path.voice?![0,2,4].includes(flags):flags!==0))return;
  path.lastProbe=now;path.lastProbeSeq=value.seq;
  const bucket=Math.floor(now/COOKIE_MS),proof=pathProof(id,from,bucket),echo=value.payload.subarray(1,PROOF_BYTES);
  const verified=timingSafeEqual(echo,proof)||timingSafeEqual(echo,pathProof(id,from,bucket-1));
  // A return-routability challenge prevents an authenticated user from reflecting speech at a third party.
  if(verified){
   if(!sameAddress(path.remote,from)||now>=path.until){if(!path.repairVoice)path.frames?.clear();if(path.remote)path.voice?.bridge()}
   path.remote=from;path.until=now+(path.voice?VOICE_LEASE_MS:LEASE_MS);path.remoteMode=flags>>1;
   path.voice?.observe(value.seq,now);
  }else if(sameAddress(path.remote,from)&&echo.equals(emptyProof.subarray(1))){path.until=0;if(!path.repairVoice)path.frames?.clear()}
  const reply=Buffer.alloc(value.payload.length);reply[0]=verified?1|((path.voice?.mode||0)<<1):0;proof.copy(reply,1);
  if(reply.length===PROBE_ECHO_BYTES)reply.writeUInt32BE(value.seq,PROOF_BYTES);
  transmit(socket,path.packets,ACK,reply,from);
 });
 return service;

 function attach({peer,live,receive,lane,compact=false,repairVoice=false}){
  if(!service.online)return null;
  const voice=lane==='voice',latest=new Map();
  const id=randomBytes(16).toString('hex'),up=randomBytes(32),down=randomBytes(32);
  const packets=new MediaPackets(id,down,up);
  const state={peer,live,receive,packets,repairVoice,frames:voice?new SpeechFrames(compact||repairVoice,undefined,repairVoice):null,voice:voice?new VoiceDelivery(packets):null,at:performance.now(),burst:0,lastProbe:-Infinity,lastProbeSeq:0,lastSentSpeech:-Infinity,remote:null,remoteMode:VOICE_UDP,remotePressureUntil:0,until:0,assistAt:-Infinity};
  // A sender's gap can otherwise block the room for a second reorder
  // window before each receiver gets a chance to repair its own route.
  if(voice&&repairVoice)state.frames.reorderTimeout=VOICE_INGRESS_REORDER_MS;
  const ready=()=>service.online&&performance.now()<state.until&&!!state.remote&&live();
  paths.set(id,state);
  return{
   offer:{type:voice?'voice-udp-offer':'music-udp-offer',version:voice?repairVoice?4:compact?3:2:1,id,up:up.toString('hex'),down:down.toString('hex'),
    ...(voice&&repairVoice?{probeEcho:true}:{})},
   ready,
   route(){
    if(!voice||!ready()||state.remoteMode===VOICE_TCP&&state.voice.mode===VOICE_TCP)return 'tcp';
    if(repairVoice)return 'mixed';
    const now=performance.now();
    return state.remoteMode===VOICE_UDP&&state.voice.mode===VOICE_UDP&&
      now-(state.until-VOICE_LEASE_MS)<VOICE_ACK_STALLED_MS&&now-state.assistAt>=VOICE_ASSIST_MS?'udp':'mixed';
   },
   needsBandwidth(){
    const now=performance.now();
    return !!voice&&!!state.remote&&now-Math.max(state.lastSentSpeech,state.voice.lastSpeechAt)<1600&&
      (now<state.voice.unstableUntil||now<state.remotePressureUntil||now-state.assistAt<VOICE_ASSIST_MS||now-state.lastProbe<1800&&(state.remoteMode!==VOICE_UDP||state.voice.mode!==VOICE_UDP||now>=state.until));
   },
   acceptVoice(meta){
    if((latest.get(meta.epoch)??-Infinity)>=meta.timestamp)return false;
    latest.delete(meta.epoch);latest.set(meta.epoch,meta.timestamp);
    if(latest.size>8)latest.delete(latest.keys().next().value);
    return true;
   },
   mergeVoice(raw){return !!state.frames&&state.frames.mergeTCP(raw,peer,receive)},
   sendVoice(raw,meta){
    if(!state.frames)return false;
    const now=state.lastSentSpeech=performance.now(),verifiedAt=state.until-VOICE_LEASE_MS;
    if(!ready()||state.remoteMode===VOICE_TCP)return false;
    // Keep the UDP copy flowing while a late probe puts TCP on standby.
    return transmit(socket,state.packets,SPEECH,state.frames.encode(raw,meta),state.remote)&&!repairVoice&&state.remoteMode===VOICE_UDP&&now-verifiedAt<VOICE_ACK_STALLED_MS&&now-state.assistAt>=VOICE_ASSIST_MS;
   },
   assist(){const now=performance.now();if(voice&&now-state.assistAt>=VOICE_ASSIST_COOLDOWN_MS)state.assistAt=now},
   pressure(){if(voice)state.remotePressureUntil=performance.now()+5000},
   sendMusic(packet){return !voice&&ready()&&transmit(socket,state.packets,MUSIC,packet,state.remote)},
   fallback(){state.until=0;if(!repairVoice)state.frames?.clear();state.voice?.bridge()},
   close(){paths.delete(id);state.frames?.clear()}
  };
 }
}

export function connectMediaUDP(offer,address,port,peer,{lane,receive,status,pressure=()=>{},assist=()=>{}}){
 address=ip(address);
 if(!isIP(address)||!Number.isInteger(port)||port<1||port>65535||!(lane==='voice'?[2,3,4]:[1]).includes(offer?.version)||!/^[a-f0-9]{32}$/.test(offer.id)||!keyFormat.test(offer.up)||!keyFormat.test(offer.down)||offer.up===offer.down)return null;
 const socket=createSocket(isIP(address)===6?'udp6':'udp4');
 const packets=new MediaPackets(offer.id,Buffer.from(offer.up,'hex'),Buffer.from(offer.down,'hex')),frames=lane==='voice'?new SpeechFrames(offer.version>=3,requestVoiceAssist,offer.version===4):null;
 const voice=frames?new VoiceDelivery(packets):null;
 const lease=voice?VOICE_LEASE_MS:LEASE_MS;
 const probeEcho=!!voice&&offer.version===4&&offer.probeEcho===true,probes=new Map();
 let closed=false,connected=false,active=false,lastAck=-Infinity,lastProof=-Infinity,proof=emptyProof,timer,voiceCheck,lastPing=-Infinity,lastAckSeq=0;
 let sendMode=VOICE_UDP,reportedActive=false,reportedMode='tcp',reportedReserve=0,lastAssist=-Infinity,rtt=0;
 function publish(notifyRemote=false){
  const mode=!active||voice?.mode===VOICE_TCP&&sendMode===VOICE_TCP?'tcp':!voice||offer.version!==4&&voice.mode===VOICE_UDP&&sendMode===VOICE_UDP?'udp':'mixed';
  const reserve=voice?(offer.version===4?(probeEcho&&rtt>=170?330:rtt>=105?240:rtt>=58?195:155):mode==='mixed'?100:0):0;
  if(frames?.repair)frames.reorderTimeout=Math.min(REPAIR_REORDER_MS,reserve-35);
  if(reportedActive===active&&reportedMode===mode&&reportedReserve===reserve)return;
  reportedActive=active;reportedMode=mode;reportedReserve=reserve;status(active,mode,notifyRemote,reserve);
 }
 function setActive(value,notifyRemote=false){
  if(active!==value){active=value;if(offer.version!==4)frames?.clear();if(!value)voice?.bridge()}
  publish(notifyRemote);
 }
 function requestVoiceAssist(now){
  if(!active||now-lastAssist<VOICE_ASSIST_COOLDOWN_MS)return;
  lastAssist=now;assist();
 }
 function checkVoice(){
  if(!active||voice.mode!==VOICE_UDP)return;
  const now=performance.now(),speechGap=now-voice.lastSpeechAt;
  // Request brief TCP overlap before the next UDP probe, without changing the path state.
  if(now-lastAck>=VOICE_ACK_STALLED_MS||speechGap>=VOICE_SPEECH_GAP_MS&&speechGap<950)requestVoiceAssist(now);
 }
 function probe(){
  const now=performance.now();if(!connected||now-lastPing<85)return;
  lastPing=now;
  if(now-lastAck>=lease)setActive(false,true);
  const body=Buffer.alloc(probeEcho?PROBE_ECHO_BYTES:PROOF_BYTES);
  if(now-lastProof<lease)proof.copy(body);
  body[0]=(voice?.mode||0)<<1;
  if(transmit(socket,packets,PROBE,body)&&probeEcho){
   probes.set(packets.sent,now);
   if(probes.size>8)probes.delete(probes.keys().next().value);
  }
 }
 socket.on('error',()=>{if(!connected)close()});
 socket.on('message',packet=>{
  if(closed)return;
  const value=packets.decode(packet,ACK,frames?SPEECH:MUSIC,probeEcho);if(!value)return;
  if(value.type===SPEECH){if(active){voice.receivedSpeech(performance.now());frames.deliver(value.payload,undefined,receive)}return}
  if(value.type===MUSIC){if(active)receive(value.payload);return}
  const flags=value.payload[0];
  if(value.seq<=lastAckSeq||!(voice?[0,1,3,5]:[0,1]).includes(flags))return;
  lastAckSeq=value.seq;
  const previous=proof;proof=Buffer.from(value.payload.subarray(0,PROOF_BYTES));proof[0]=0;lastProof=performance.now();
  // A congested reply can arrive after the following probe was sent.
  const probeId=value.payload.length===PROBE_ECHO_BYTES?value.payload.readUInt32BE(PROOF_BYTES):0;
  const sent=probeEcho?probes.get(probeId):lastPing;
  if(probeId)probes.delete(probeId);
  if(flags&1){
   const previousMode=voice?.mode;
   sendMode=flags>>1;lastAck=lastProof;
   const sample=lastAck-sent;
   if(sample>=0&&sample<=750)rtt=rtt?rtt*.85+sample*.15:sample;
   voice?.observe(value.seq,lastAck);setActive(true);
   if(previousMode!==voice?.mode){
    if(previousMode===VOICE_UDP&&voice.mode===VOICE_BACKUP)requestVoiceAssist(lastAck);
    probe();
   }
  }
  else{setActive(false);if(!proof.equals(previous))probe()}
 });
 socket.connect(port,address,()=>{
  if(closed)return;
  connected=true;probe();timer=setInterval(probe,voice?VOICE_PING_MS:PING_MS);timer.unref();
  if(voice){voiceCheck=setInterval(checkVoice,VOICE_CHECK_MS);voiceCheck.unref()}
 });
  return{send(raw){
  if(!frames||!active||sendMode===VOICE_TCP||performance.now()-lastAck>=lease)return false;
  const meta=speech(raw,peer);if(!meta)return false;
  if(socket.getSendQueueCount()>3){pressure();return false}
  return transmit(socket,packets,SPEECH,frames.encode(raw,meta))&&offer.version!==4&&sendMode===VOICE_UDP&&performance.now()-lastAck<VOICE_ACK_STALLED_MS;
 },receiveTCP(raw){
  const interleaved=active&&voice?.mode!==VOICE_TCP&&performance.now()-voice?.lastSpeechAt<VOICE_SPEECH_GAP_MS;
  return !!frames&&frames.mergeTCP(raw,undefined,receive,interleaved);
 },close};
 function close(){if(closed)return;closed=true;connected=false;clearInterval(timer);clearInterval(voiceCheck);setActive(false);try{socket.close()}catch{}}
}
