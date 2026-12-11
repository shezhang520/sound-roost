const captures=new WeakMap();
const noiseLevels=['off','low','medium','high'];
let noiseModel;

export async function setOutput(element,id=''){
 if(typeof element.setSinkId==='function')await element.setSinkId(id);
 else if(id&&id!=='default')throw Error('当前浏览器不支持输出设备切换，请使用 Edge 或 Chrome');
}

export async function listAudioDevices(){
 const devices=await navigator.mediaDevices.enumerateDevices();
 return {inputs:devices.filter(d=>d.kind==='audioinput'),outputs:devices.filter(d=>d.kind==='audiooutput')};
}

export function warmMicrophoneNoise(){
 if(!globalThis.window?.tongpin||typeof WebAssembly==='undefined')return Promise.resolve(null);
 return noiseModel??=fetch('/rnnoise-jitsi-0.2.1.wasm',{signal:AbortSignal.timeout(3000)}).then(async response=>{
  if(!response.ok)throw Error('RNNoise asset unavailable');
  return WebAssembly.compile(await response.arrayBuffer());
 }).catch(()=>{noiseModel=undefined;return null});
}

function configureNoise(capture,level){
 if(capture.closed)return Promise.resolve();
 const enhanced=!!capture.model&&capture.enhanced;
 capture.node.port.postMessage({level});
 capture.filter.frequency.setTargetAtTime(level==='off'?0:70,capture.context.currentTime,.02);
 // Keep the device's echo cancellation. Stacking two suppressors can
 // attenuate quiet speech, so the browser is the fallback suppressor.
 const enabled=!enhanced&&level!=='off';
 if(enabled===capture.browserNoise)return capture.constraints;
 capture.browserNoise=enabled;
 capture.constraints=capture.constraints.catch(()=>{}).then(()=>{
  if(!capture.closed)return capture.raw.getAudioTracks()[0]?.applyConstraints({...capture.deviceConstraints,noiseSuppression:enabled});
 });
 return capture.constraints;
}

function enableModel(capture){
 if(!capture.desktop||capture.model||capture.closed||capture.level==='off')return;
 void warmMicrophoneNoise().then(model=>{
  if(!model||capture.closed||capture.model||capture.level==='off')return;
  capture.model=model;
  capture.node.port.postMessage({model});
 }).catch(()=>{capture.model=null});
}

export async function acquireMicrophone(id='',level='medium',volume=1){
 if(!noiseLevels.includes(level))level='medium';
 // Browser processing is ready as soon as the device opens. The optional
 // local model can initialize in the background while this track is in use.
 const deviceConstraints={
  ...(id&&id!=='default'?{deviceId:{exact:id}}:{}),echoCancellation:true,
  noiseSuppression:level!=='off',autoGainControl:false,channelCount:1,sampleRate:48000,
 };
 const raw=await navigator.mediaDevices.getUserMedia({audio:deviceConstraints,video:false});
 let context,node;
 try{
  context=new AudioContext({sampleRate:48000,latencyHint:'interactive'});
  await context.resume();await context.audioWorklet.addModule('/noise-gate.js');
  const source=context.createMediaStreamSource(raw),filter=context.createBiquadFilter();
  filter.type='highpass';filter.frequency.value=level==='off'?0:70;filter.Q.value=.7;
  const desktop=!!globalThis.window?.tongpin&&context.sampleRate===48000;
  node=new AudioWorkletNode(context,'tongpin-noise-gate',{
   numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],processorOptions:{level,aligned:desktop},
  });
  const destination=context.createMediaStreamDestination(),gain=context.createGain(),limiter=context.createDynamicsCompressor();
  gain.gain.value=normalizedGain(volume);
  limiter.threshold.value=-1;limiter.knee.value=3;limiter.ratio.value=16;limiter.attack.value=.002;limiter.release.value=.12;
  source.connect(filter).connect(node).connect(gain).connect(limiter).connect(destination);
  const capture={raw,node,filter,gain,context,desktop,deviceConstraints,level,enhanced:false,browserNoise:level!=='off',constraints:Promise.resolve(),closed:false};
  node.port.onmessage=({data})=>{
   if(capture.closed||typeof data?.rnnoise!=='boolean')return;
   capture.enhanced=data.rnnoise;
   void configureNoise(capture,capture.level).catch(()=>{
    // If echo-only capture constraints cannot be applied, avoid stacking.
    if(!capture.closed&&capture.enhanced){
     capture.enhanced=false;capture.node.port.postMessage({useFallback:true});
     void configureNoise(capture,capture.level).catch(()=>{});
    }
   });
  };
  const stop=()=>{
   if(capture.closed)return;
   capture.closed=true;node.port.onmessage=null;node.port.close?.();
   raw.getTracks().forEach(track=>track.stop());source.disconnect();node.disconnect();void context.close();
  };
  for(const track of destination.stream.getTracks()){
   const original=track.stop.bind(track);
   track.stop=()=>{original();stop()};
  }
  raw.getAudioTracks()[0].onended=()=>{
   for(const track of destination.stream.getTracks()){
    track.stop();track.dispatchEvent?.(new Event('ended'));
   }
  };
  captures.set(destination.stream,capture);
  enableModel(capture);
  return destination.stream;
 }catch(error){
  raw.getTracks().forEach(track=>track.stop());node?.disconnect();void context?.close();throw error;
 }
}

export async function updateMicrophoneNoise(stream,level){
 if(!noiseLevels.includes(level))throw Error('降噪等级无效');
 const capture=captures.get(stream);
 if(!capture||capture.level===level)return;
 capture.level=level;
 await configureNoise(capture,level);
 enableModel(capture);
}

function normalizedGain(value){return Number.isFinite(value)?Math.max(0,Math.min(2,value)):1}
export function updateMicrophoneGain(stream,value){
 const capture=captures.get(stream);
 if(capture)capture.gain.gain.setTargetAtTime(normalizedGain(value),capture.context.currentTime,.015);
}
