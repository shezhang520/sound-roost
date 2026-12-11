// Keep loopback buffers from hiding the actual mapped/TLS uplink congestion.
// Only the dedicated music lane can pause reads. A mixed lane must keep
// consuming speech and control messages even when its music cannot keep up.
import {VOICE_QUEUE_BYTES} from '../lib/stream-stability.mjs';
export function proxyPolicy(lane,queued,binary=true,meta=null){
 if(lane==='interactive-input')return binary?'drop':queued>4096?'close':'send';
 if(!binary)return queued>400000?'close':'send';
 if(lane==='music')return queued>64000?'pause':'send';
 if(lane==='voice'||meta?.stream==='mic')return queued>VOICE_QUEUE_BYTES?'drop':'send';
 if(lane==='audio'||meta?.kind==='audio')return queued>32000?'drop':'send';
 return queued>64000?'drop':'send';
}
function header(data){try{if(data.length<5)return null;const n=data.readUInt32BE(0);if(n>8192||n+4>=data.length)return null;return JSON.parse(data.subarray(4,n+4))}catch{return null}}
export function mediaReadyQueue(){
 const rows=[];let bytes=0;
 return{push(data,binary){rows.push([data,binary]);bytes+=data.length;while(rows.filter(v=>v[1]).length>8||bytes>128000||rows.length>40){const at=rows.findIndex(v=>v[1]);if(at<0)return false;bytes-=rows.splice(at,1)[0][0].length}return true},drain(){const next=rows.splice(0);bytes=0;return next}};
}
export function mediaForwarder({source,target,lane='main',onQueue=()=>{},onKey=()=>{},clock=Date.now}){
 const waitingKeys=new Set();let paused=false,closed=false,lastReport=0,lastKey=0,peak=0;
 const report=force=>{if(lane==='interactive-input')return;const now=clock(),queued=target.bufferedAmount||0;peak=Math.max(peak,queued);
  if(force||now-lastReport>=(peak>36000?230:800)){lastReport=now;onQueue(peak);peak=0}
 };
 const resume=()=>{if(closed)return;report(false);if(paused&&target.bufferedAmount<16000){paused=false;source.resume()}};
 const timer=lane==='interactive-input'?null:setInterval(resume,40);timer?.unref?.();
 return{send(data,binary){if(closed||target.readyState!==1)return;const queued=target.bufferedAmount||0,meta=binary&&(lane==='main'||lane==='audio'&&queued>VOICE_QUEUE_BYTES)?header(data):null,policy=proxyPolicy(lane,queued,binary,meta);report(false);
  if(policy==='close'){target.close(1013,'媒体控制连接拥堵，正在重新连接');return}
  if(meta?.kind==='video'){
   const key=meta.peer+':'+meta.stream+':'+(meta.liveQuality||'');
   if(policy==='drop'){waitingKeys.add(key);return}
   if(waitingKeys.has(key)){if(meta.type!=='key'){if(clock()-lastKey>260){lastKey=clock();onKey(meta)}return}waitingKeys.delete(key)}
  }else if(policy==='drop')return;
  target.send(data,{binary,compress:false});
  if(policy==='pause'&&!paused){paused=true;source.pause()}
 },close(){if(closed)return;closed=true;clearInterval(timer);if(paused)source.resume();waitingKeys.clear()},sample:()=>report(true)};
}
