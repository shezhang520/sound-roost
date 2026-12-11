import {randomBytes,randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {connectMediaUDP} from './media-udp.mjs';
import {mediaPacket} from './media-security.mjs';

const frameCount=40;
const frameDuration=20000;
const opusSilence=Buffer.from([0xf8,0xff,0xfe]);

function voiceFrames(){
 const peer=randomUUID(),epoch=randomUUID(),sent=new Map(),replies=new Map();
 let complete;
 return {peer,read:raw=>{
  const meta=mediaPacket(raw,peer);
  if(meta?.epoch!==epoch||!sent.has(meta.timestamp)||replies.has(meta.timestamp))return;
  replies.set(meta.timestamp,performance.now()-sent.get(meta.timestamp));
  if(replies.size===frameCount)complete?.();
 },async run(send){
  for(let i=0;i<frameCount;i++){
   const timestamp=i*frameDuration;
   const header=Buffer.from(JSON.stringify({peer,epoch,timestamp,duration:frameDuration,stream:'mic',kind:'audio',type:'key',config:{codec:'opus',sampleRate:48000,numberOfChannels:1}}));
   const raw=Buffer.alloc(4+header.length+opusSilence.length);
   raw.writeUInt32BE(header.length);header.copy(raw,4);opusSilence.copy(raw,4+header.length);
   sent.set(timestamp,performance.now());send(raw);
   if(i<frameCount-1)await delay(frameDuration/1000);
  }
  if(replies.size<sent.size)await new Promise(resolve=>{
   const timer=setTimeout(resolve,950);
   complete=()=>{clearTimeout(timer);resolve()};
  });
  const samples=[...sent.keys()].flatMap(stamp=>replies.has(stamp)?[replies.get(stamp)]:[]);
  const sorted=[...samples].sort((a,b)=>a-b);
  const variation=samples.slice(1).map((value,i)=>Math.abs(value-samples[i]));
  return {reachable:true,sent:sent.size,received:replies.size,
   ms:sorted.length?Math.round(sorted[Math.floor(sorted.length/2)]):null,
   jitterMs:variation.length?Math.round(variation.reduce((a,b)=>a+b,0)/variation.length):null};
 }};
}

// Both paths are scoped to this diagnostic. Real members never receive these frames.
async function probeUDP(media,address,port){
 if(!media?.online)return {reachable:false,reason:'listener'};
 const frames=voiceFrames();
 let client,timer,live=true;
 const lease=media.attach({peer:frames.peer,lane:'voice',compact:true,live:()=>live,receive:raw=>{
  const meta=mediaPacket(raw,frames.peer);
  if(meta)lease.sendVoice(raw,meta);
 }});
 if(!lease)return {reachable:false,reason:'listener'};
 try{
  const ready=await new Promise(resolve=>{
   timer=setTimeout(()=>resolve(false),2800);
   client=connectMediaUDP(lease.offer,address,port,frames.peer,{lane:'voice',status:active=>{if(active)resolve(true)},receive:frames.read});
   if(!client)resolve(false);
  });
  clearTimeout(timer);
  return ready?await frames.run(raw=>client.send(raw)):{reachable:false,reason:'timeout'};
 }finally{live=false;clearTimeout(timer);client?.close();lease.close()}
}

export class VoiceDiagnostics{
 constructor(wss,agent){this.wss=wss;this.agent=agent;this.tickets=new Map()}
 upgrade(listener,req,socket,head){
  const token=req.headers['x-tongpin-voice-check'],ticket=this.tickets.get(token);
  if(req.method!=='GET'||req.headers.origin||!ticket||ticket.listener!==listener||performance.now()>ticket.expires){
   socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;
  }
  this.tickets.delete(token);
  this.wss.handleUpgrade(req,socket,head,ws=>{
   let count=0;
   const timer=setTimeout(()=>ws.terminate(),5000);timer.unref();
   ws.on('error',()=>{});
   ws.once('close',()=>clearTimeout(timer));
   ws.on('message',(raw,binary)=>{
    if(!binary||raw.length>1024||++count>frameCount||!mediaPacket(raw,ticket.peer)){ws.close(1008);return}
    ws.send(raw,{binary:true,compress:false});
   });
  });
 }
 async check(listener,target,udpPort){
  const host=target.address;
  const bound=listener?.address()?.address;
  const address=isIP(host)?Promise.resolve(host):lookup(host,{family:bound==='::'?0:isIP(bound)||0}).then(value=>value.address,()=>null);
  const udp=address.then(ip=>ip?probeUDP(listener?.voiceUDP,ip,udpPort):{reachable:false,reason:'dns'});
  const tcp=listener?this.probeTCP(listener,target):Promise.resolve({reachable:false});
  return {udp:await udp,tcp:await tcp};
 }
 async probeTCP(listener,target){
  const frames=voiceFrames(),token=randomBytes(24).toString('hex'),agent=this.agent(target.fp,target);
  const hostname=isIP(target.address)===6?'['+target.address+']':target.address;
  let ws;
  this.tickets.set(token,{listener,peer:frames.peer,expires:performance.now()+3500});
  try{
   ws=new WebSocket('wss://'+hostname+':'+target.port+'/voice-check',{
    agent,headers:{'X-Tongpin-Voice-Check':token},handshakeTimeout:3400,perMessageDeflate:false,maxPayload:1024
   });
   const ready=await new Promise(resolve=>{
    ws.on('error',()=>resolve(false));ws.once('close',()=>resolve(false));ws.once('open',()=>resolve(true));
    ws.on('message',(raw,binary)=>{if(binary)frames.read(raw)});
   });
   return ready?await frames.run(raw=>{if(ws.readyState===WebSocket.OPEN)ws.send(raw,{binary:true,compress:false},()=>{})}):{reachable:false};
  }catch{return {reachable:false}}
  finally{this.tickets.delete(token);ws?.terminate();agent.destroy()}
 }
}
