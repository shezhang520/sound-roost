// Trusted music-only network/decoder. No plugin code, devices or arbitrary endpoints.
let socket,initialized=false,closed=false,heartbeat,retryTimer,retries=0,route;const streams=new Map(),controls=new Map(),text=new TextDecoder();
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
function remove(key){const state=streams.get(key);if(!state)return;streams.delete(key);if(state.decoder.state!=='closed')state.decoder.close();state.port?.close()}
function stop(){if(closed)return;closed=true;clearInterval(heartbeat);clearTimeout(retryTimer);socket?.close();for(const key of [...streams.keys()])remove(key);close()}
function fail(){if(closed)return;postMessage({type:'fallback'});stop()}
function musicControl(value){
 if(!uuid(value?.peer)||!['reset','pause','resume'].includes(value.action))return;
 const exact=uuid(value.epoch)&&Number.isSafeInteger(value.revision)&&value.revision>0,previous=controls.get(value.peer);
 if(previous?.revision&&(!exact||value.revision<=previous.revision))return;
 const blocked=previous?.blocked||new Set();
 for(const[key,state]of streams)if(key.startsWith(value.peer+':')){
  if(!exact)blocked.add(state.epoch);
  state.pending=[];state.port?.postMessage({type:'reset'});state.decoder.reset();state.decoder.configure({codec:'opus',sampleRate:48000,numberOfChannels:2});
  if(exact)state.epoch=value.epoch;
  state.lastArrival=state.lastStamp=0;state.gap=state.jitter=0;
 }
 while(blocked.size>16)blocked.delete(blocked.values().next().value);
 if(controls.size>=512&&!controls.has(value.peer))controls.delete(controls.keys().next().value);
 controls.set(value.peer,{epoch:exact?value.epoch:null,revision:exact?value.revision:0,paused:value.action==='pause',blocked});
}
function report(){if(socket?.readyState!==1)return;let level=0;const now=performance.now();for(const state of streams.values()){
 if(now-state.lastArrival<3000)level=Math.max(level,state.gap>180||state.jitter>65?3:state.gap>90||state.jitter>35?2:state.jitter>18?1:0);
 state.gap=0;
 }socket.send(JSON.stringify({type:'playback-health',level}));}
function receive(buffer){
 try{
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<6||buffer.byteLength>16384)return;
  const n=new DataView(buffer).getUint32(0);if(n>8192||n+4>=buffer.byteLength)return;
  const meta=JSON.parse(text.decode(new Uint8Array(buffer,4,n))),cfg=meta.config;
  if(!uuid(meta.peer)||!uuid(meta.epoch)||meta.kind!=='audio'||!['mic','music'].includes(meta.stream)||cfg?.codec!=='opus'||cfg.sampleRate!==48000||![1,2].includes(cfg.numberOfChannels)||!Number.isFinite(meta.timestamp))return;
  const control=controls.get(meta.peer);if(control&&(control.paused||control.epoch&&control.epoch!==meta.epoch||control.blocked.has(meta.epoch)))return;
  const key=meta.peer+':'+meta.stream;let state=streams.get(key);
  if(meta.musicQuality&&(!state||state.reportedQuality!==meta.musicQuality||performance.now()-(state.qualityAt||0)>1500)){postMessage({type:'quality',peer:meta.peer,musicQuality:meta.musicQuality,musicBitrate:meta.musicBitrate});if(state){state.reportedQuality=meta.musicQuality;state.qualityAt=performance.now()}}
  if(state&&state.epoch!==meta.epoch){state.port?.postMessage({type:'reset'});state.decoder.reset();state.decoder.configure({...cfg,...(cfg.description?{description:new Uint8Array(cfg.description)}:{})});state.epoch=meta.epoch;state.pending=[];state.lastStamp=state.lastArrival=0;state.gap=state.jitter=0}
  if(!state){
   if(streams.size>=32)return;
   state={epoch:meta.epoch,port:null,pending:[],lastArrival:0,lastStamp:0,gap:0,jitter:0,underruns:0,decoder:null};
   state.decoder=new AudioDecoder({output:audio=>{try{
    if(closed||streams.get(key)!==state||audio.numberOfFrames>48000)return;
    const left=new Float32Array(audio.numberOfFrames),right=new Float32Array(audio.numberOfFrames),output=new Float32Array(audio.numberOfFrames*2);
    audio.copyTo(left,{planeIndex:0,format:'f32-planar'});if(audio.numberOfChannels>1)audio.copyTo(right,{planeIndex:1,format:'f32-planar'});else right.set(left);
    for(let i=0;i<left.length;i++){output[i*2]=left[i];output[i*2+1]=right[i]}
    if(state.port)state.port.postMessage(output.buffer,[output.buffer]);else{if(state.pending.length>=64){fail();return}state.pending.push(output.buffer)}
   }finally{audio.close()}},error:fail});
   state.decoder.configure({...cfg,...(cfg.description?{description:new Uint8Array(cfg.description)}:{})});streams.set(key,state);postMessage({type:'stream',peer:meta.peer,stream:meta.stream});
  }
  const now=performance.now(),stamp=meta.timestamp/1000;if(state.lastArrival){const deviation=now-state.lastArrival-(stamp-state.lastStamp);state.gap=Math.max(state.gap,Math.max(0,deviation));state.jitter+=(Math.min(500,Math.abs(deviation))-state.jitter)/16}state.lastArrival=now;state.lastStamp=stamp;
  if(state.decoder.decodeQueueSize>96){fail();return}
  state.decoder.decode(new EncodedAudioChunk({type:meta.type,timestamp:meta.timestamp,data:new Uint8Array(buffer,4+n)}));
 }catch{fail()}
}
async function start(value){
 if(initialized)return;initialized=true;if(!uuid(value.peer)||!uuid(value.room))return fail();
 if(typeof AudioDecoder==='undefined'||!(await AudioDecoder.isConfigSupported({codec:'opus',sampleRate:48000,numberOfChannels:2})).supported)return fail();
 route={peer:value.peer,room:value.room};connect();
}
function connect(){
 if(closed)return;const base=location.origin.replace(/^http/,'ws');socket=new WebSocket(base+'/media?'+new URLSearchParams({...route,lane:'music'}));socket.binaryType='arraybuffer';
 socket.onmessage=e=>{if(typeof e.data!=='string')receive(e.data);else try{const v=JSON.parse(e.data);if(v.type==='music-control')musicControl(v)}catch{}};
 socket.onopen=()=>{retries=0;postMessage({type:'ready'});clearInterval(heartbeat);heartbeat=setInterval(report,2000)};socket.onerror=()=>{};
 socket.onclose=e=>{if(closed)return;clearInterval(heartbeat);if(e.code>=4000||++retries>5)return fail();for(const[key,state]of streams){state.pending=[];state.port?.postMessage({type:'reset'});state.decoder.reset();state.decoder.configure({codec:'opus',sampleRate:48000,numberOfChannels:2});state.lastArrival=state.lastStamp=0}retryTimer=setTimeout(connect,Math.min(4000,500*2**(retries-1)))};
}

onmessage=e=>{
 const value=e.data;if(value?.type==='init')void start(value).catch(fail);
 if(value?.type==='stop')stop();
 if(value?.type==='control')musicControl(value.control);
 if(value?.type==='remove'&&uuid(value.peer)){controls.delete(value.peer);for(const key of [...streams.keys()])if(key.startsWith(value.peer+':'))remove(key)}
 if(value?.type==='bind'&&uuid(value.peer)&&['mic','music'].includes(value.stream)&&e.ports[0]){const state=streams.get(value.peer+':'+value.stream);if(!state){e.ports[0].close();return}state.port=e.ports[0];state.port.onmessage=v=>{if(v.data?.type==='stats'){if(Number(v.data.underruns)>state.underruns)state.gap=250;state.underruns=Number(v.data.underruns)||0}};state.port.start();for(const bytes of state.pending)state.port.postMessage(bytes,[bytes]);state.pending=[]}
};
