import {createPlugin,pollRobot,robotAuthorizationLost} from './robot-plugin-client.mjs';
import {HostRelayRTC} from '../../lib/relay.mjs';
const hub=location.hash.slice(1),runtimes=new Map();history.replaceState(null,'',location.pathname);let pending=false;
async function create(ticket){const state=extra=>pollRobot('/robot-state',{ticket,...extra}),initial=await state({}),plugin=initial.plugin?await createPlugin(ticket):null;
 if(initial.audio===false){
  const close=()=>{plugin?.close();runtimes.delete(ticket);};
  return {close,async tick(){
   try{await plugin?.tick();}catch(error){if(robotAuthorizationLost(error))close();}
  }};
 }
 class RobotRTC extends HostRelayRTC{receive(){}sendEncoded(stream,kind,chunk,config,tier,rate){const cap=this.captures.get(stream);if(cap)this.captures.set('mic',cap);super.sendEncoded(stream==='music'?'mic':stream,kind,chunk,config,tier,rate);if(stream==='music')this.captures.delete('mic');if(stream==='music'&&this.ws?.readyState===1)runtime?.encoded()}connect(){if(this.closed)return;const ws=new WebSocket(location.origin.replace('http:','ws:')+'/robot-media?'+new URLSearchParams({ticket}));this.ws=ws;ws.binaryType='arraybuffer';ws.onopen=()=>{ws.send(JSON.stringify({type:'music-variants',version:1}));this.pingTimer=setInterval(()=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'ping',time:performance.now()}))},3000)};ws.onmessage=e=>{if(typeof e.data==='string')try{const m=JSON.parse(e.data);if(m.type==='music-profiles'){this.musicProfiles=m.profiles;this.captures.get('music')?.musicPool?.setProfiles(m.profiles)}if(m.type==='pong')this.rtt=performance.now()-m.time}catch{}};ws.onerror=()=>{};ws.onclose=()=>{this.close();runtime?.close()}}}
 let runtime;let engine;const ensureEngine=()=>engine||(engine=new RobotRTC(initial.peer,initial.room,()=>{},()=>{}));if(!initial.centerService&&!initial.external)ensureEngine();const context=new AudioContext({sampleRate:48000,latencyHint:'interactive'}),audio=new Audio(),source=context.createMediaElementSource(audio),destination=context.createMediaStreamDestination(),gain=context.createGain(),silent=context.createGain();gain.gain.value=.6;silent.gain.value=0;source.connect(gain).connect(destination);gain.connect(silent).connect(context.destination);await context.resume();let revision=-1,closed=false,loading=false;
 const report=async data=>{
  for(let attempt=0;attempt<2&&!closed;attempt++)try{await state(data);return}catch(error){
   if(robotAuthorizationLost(error)){runtime.close();return}
   if(!attempt)await new Promise(resolve=>setTimeout(resolve,500));
  }
 };let announced=-1,pcmSocket=null,pcmNode=null,pcmWorker=null,workerFallback=false;
 let encoderRetryAt=0,encoderFailures=0;
 function restartEncoder(worker,message){
  if(closed||pcmWorker!==worker)return;
  worker.terminate();pcmWorker=null;
  encoderRetryAt=performance.now()+Math.min(8000,600*2**Math.min(4,encoderFailures++));
  if(encoderFailures===3)void report({playbackError:String(message||'音乐线程暂时不可用，正在重连').slice(0,120)});
 }
 function startEncoder(){
  const worker=pcmWorker=new Worker('/music-encoder-worker.js');
  worker.onmessage=e=>{
   if(closed||pcmWorker!==worker)return;
   const value=e.data;
   if(value.type==='unsupported'){worker.terminate();pcmWorker=null;workerFallback=true}
   else if(value.type==='error')restartEncoder(worker,value.message);
   else if(value.type==='stats'){runtime.audioStats=value;if(value.sent>50)encoderFailures=0}
  };
  worker.onerror=()=>restartEncoder(worker);
  worker.postMessage({type:'init',peer:initial.peer,room:initial.room,ticket});
 }
 runtime={
  encoded(){if(!closed&&audio.currentSrc&&!audio.paused&&audio.currentTime>.12&&announced!==revision){announced=revision;void report({playing:String(revision)})}},
  async tick(){
   if(closed||loading)return;
   loading=true;
   try{
    let value;
    try{await plugin?.tick();value=await state({})}catch(error){if(robotAuthorizationLost(error))runtime.close();return}
    if(closed)return;
    if(value.external){
     if(engine&&!pcmSocket){workerFallback=true;audio.pause();audio.removeAttribute('src');audio.load()}
     if(!pcmWorker&&!workerFallback){if(performance.now()>=encoderRetryAt){await context.suspend();if(!closed)startEncoder()}return}
     if(pcmWorker)return;
     if(!pcmSocket){
      await context.audioWorklet.addModule('/robot-audio-player.js');
      pcmNode=new AudioWorkletNode(context,'tongpin-center-player',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
      pcmNode.connect(destination);await context.resume();await ensureEngine().setMedia(null,null,destination.stream,null);
      pcmSocket=new WebSocket(location.origin.replace('http:','ws:')+'/robot-external-pcm?'+new URLSearchParams({ticket}));pcmSocket.binaryType='arraybuffer';
      pcmSocket.onmessage=e=>{if(e.data instanceof ArrayBuffer)pcmNode.port.postMessage(e.data,[e.data]);else try{const value=JSON.parse(e.data);if(value.type==='control')pcmNode.port.postMessage(value)}catch{}};
      pcmSocket.onclose=()=>runtime.close();
     }
     return;
    }
    if(value.revision===revision)return;
    audio.onended=audio.onerror=null;audio.pause();audio.removeAttribute('src');audio.load();revision=value.revision;announced=-1;
    const selected=revision;
    if(value.url){
     await context.resume();await ensureEngine().setMedia(null,null,destination.stream,null);
     audio.onended=()=>void report({ended:String(selected)});audio.onerror=()=>void report({failed:String(selected)});audio.src=value.url;
     try{await audio.play()}catch{await report({failed:String(selected)})}
    }else{
     if(engine){await engine.setMedia(null,null,null,null);await engine.context.suspend()}
     await context.suspend();
    }
   }catch{runtime.close()}finally{loading=false}
  },
  close(){if(closed)return;closed=true;pcmWorker?.postMessage({type:'close'});pcmWorker?.terminate();pcmWorker=null;pcmSocket?.close();pcmNode?.disconnect();plugin?.close();audio.onended=audio.onerror=null;audio.pause();audio.removeAttribute('src');audio.load();engine?.close();void context.close();runtimes.delete(ticket)},
 };
 return runtime;
}
async function tick(){
 if(pending)return;pending=true;
 try{
  let tickets;
  try{({tickets}=await pollRobot('/robot-hub-state',{ticket:hub}))}catch(error){
   if(robotAuthorizationLost(error))for(const runtime of runtimes.values())runtime.close();
  }
  if(Array.isArray(tickets)){
   const active=new Set(tickets);
   for(const [ticket,runtime] of runtimes)if(!active.has(ticket))runtime.close();
   for(const ticket of active)if(!runtimes.has(ticket))try{runtimes.set(ticket,await create(ticket))}catch{}
  }
  await Promise.allSettled([...runtimes.values()].map(runtime=>runtime.tick()));
 }finally{pending=false}
}
setInterval(()=>void tick(),800);void tick();window.addEventListener('pagehide',()=>{for(const r of runtimes.values())r.close()});
