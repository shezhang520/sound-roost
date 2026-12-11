import {browserTabShare} from './share-capture.mjs';
async function musicLevel(context,source,destination){await context.audioWorklet.addModule('/music-level.js');const level=new AudioWorkletNode(context,'tongpin-music-level',{outputChannelCount:[2]}),limiter=context.createDynamicsCompressor();limiter.threshold.value=-2;limiter.knee.value=3;limiter.ratio.value=12;limiter.attack.value=.003;limiter.release.value=.2;source.connect(level).connect(limiter).connect(destination);return level}
export async function nativeMusic(source,onEnded,system=false,application=false,desktop=false){
 const context=new AudioContext({sampleRate:48000,latencyHint:'interactive'});let socket,closed=false,node,destination,ticket;
 const close=()=>{if(closed)return;closed=true;socket?.close();node?.disconnect();destination?.stream.getTracks().forEach(t=>t.stop());void context.close();if(ticket)void (system?window.tongpin.systemAudioStop({ticket}):window.tongpin.musicStop({ticket})).catch(()=>{})};
 try{
  await context.resume();await context.audioWorklet.addModule('/music-player.js');
  node=new AudioWorkletNode(context,'tongpin-music-player',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
  destination=context.createMediaStreamDestination();if(system)node.connect(destination);else await musicLevel(context,node,destination);
  const result=await (desktop?window.tongpin.desktopAudioStart():application?window.tongpin.shareAudioStart({id:source.id,started:source.started}):system?window.tongpin.systemAudioStart():window.tongpin.musicStart({id:source.id,started:source.started}));ticket=result.ticket;
  socket=new WebSocket(location.origin.replace('http:','ws:').replace('https:','wss:')+'/native-audio?'+new URLSearchParams({ticket:result.ticket}));socket.binaryType='arraybuffer';
  let remainder=new Uint8Array(0);
  socket.onmessage=e=>{if(closed||typeof e.data==='string')return;const bytes=new Uint8Array(remainder.length+e.data.byteLength);bytes.set(remainder);bytes.set(new Uint8Array(e.data),remainder.length);const n=bytes.length-bytes.length%4;remainder=bytes.slice(n);if(n){const buffer=bytes.slice(0,n).buffer;node.port.postMessage(buffer,[buffer])}};
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('无法连接本机音频组件')),6000);socket.onopen=()=>{clearTimeout(timer);resolve()};socket.onerror=()=>{clearTimeout(timer);reject(Error('本机音频连接失败'))};socket.onclose=()=>{clearTimeout(timer);reject(Error('应用音频已结束'))}});
  socket.onclose=()=>{if(!closed){close();onEnded()}};
  return {stream:destination.stream,name:result.source,close};
 }catch(e){close();throw e}
}
/** @param {()=>void} onEnded @param {{browser?:string,signal?:AbortSignal}} options */
export async function tabMusic(onEnded,{browser='edge',signal}={}){
 // Native WebView cannot select another browser's tabs; use the scoped helper.
 // The picker keeps its required video track alive, but only audio leaves that page.
 const context=new AudioContext({sampleRate:48000,latencyHint:'interactive'});let capture,destination,closed=false;
 const close=()=>{if(closed)return;closed=true;capture?.close();destination?.stream.getTracks().forEach(t=>t.stop());void context.close()};
 try{await context.resume();capture=await browserTabShare(()=>{if(!closed){close();onEnded()}},{browser,signal,quality:'720',audioOnly:true});
 if(closed||signal?.aborted){close();throw new DOMException('标签页一起听已取消','AbortError')}
 destination=context.createMediaStreamDestination();await musicLevel(context,context.createMediaStreamSource(new MediaStream(capture.stream.getAudioTracks())),destination);
 if(signal?.aborted){close();throw new DOMException('标签页一起听已取消','AbortError')}
 return{stream:destination.stream,name:'浏览器标签页 · 一起听',close};
 }catch(error){close();throw error}
}

export {musicLevel};

export const nativeSystemAudio=onEnded=>nativeMusic(null,onEnded,true);

export const nativeShareAudio=(source,onEnded)=>nativeMusic(source,onEnded,true,true);

export const nativeDesktopAudio=onEnded=>nativeMusic(null,onEnded,true,false,true);
