// Bounded recovery for a stalled local decoder/loader. This never resolves a
// new source, touches credentials, grants controls, or restarts room playback.
import {bufferAhead} from './watch-sync.mjs';
/** @param {HTMLVideoElement} video @param {any} options */
export function watchRecovery(video,{getEngine=()=>null,isPlaying=()=>false,isBusy=()=>false,isBuffering=()=>false,onFailure=()=>{},onRecover=()=>{},now=()=>Date.now(),interval=500}={}){
 let closed=false,lastTime=video.currentTime,lastProgress=now(),lastNetwork=now(),lastEdge=0,retries=0,lastAttempt=0,healthySince=0,transfer='';
 const progress=()=>{lastNetwork=now()};
 const seeking=()=>{lastTime=video.currentTime;lastProgress=now();lastNetwork=now();lastEdge=0};
 let attached=null;
 function tick(){
  if(closed)return;const hls=getEngine();if(hls!==attached){attached?.off('hlsFragLoaded',progress);attached=hls;attached?.on('hlsFragLoaded',progress)}
  const at=now(),ahead=bufferAhead(video),edge=video.currentTime+ahead;
  const bytes=[hls?.streamController?.fragCurrent,hls?.audioStreamController?.fragCurrent].map(f=>f?`${f.type}:${f.level}:${f.sn}:${f.stats?.loaded||0}`:'').join('|');
  if(bytes!==transfer){transfer=bytes;lastNetwork=at}
  if(!isPlaying()||isBusy()||video.ended||video.readyState<1){lastProgress=at;lastNetwork=at;lastTime=video.currentTime;return}
  if(Math.abs(video.currentTime-lastTime)>.04){lastProgress=at;lastTime=video.currentTime;if(!video.paused&&!video.seeking){if(!healthySince)healthySince=at;if(at-healthySince>15000)retries=0}return}
  healthySince=0;if(edge>lastEdge+.2){lastEdge=edge;lastNetwork=at}
  // A real segment still arriving gets time to complete. A paused decoder with
  // useful frames, or an idle loader with no frames, must not spin indefinitely.
  if(at-lastProgress<6000||at-lastAttempt<6000||(ahead<6||isBuffering())&&at-lastNetwork<10000)return;
  if(!hls)return;
  if(retries>=2){closed=true;clearInterval(timer);onFailure('视频缓冲未能恢复，请重新加载视频');return}
  retries++;lastAttempt=at;lastProgress=at;lastNetwork=at;onRecover();
  const position=video.currentTime;
  if(ahead>=2||retries===2){
   // MSE reattachment can reset currentTime. Hls.js restores the same position;
   // the shared clock is sampled independently and stays at the last good frame.
   hls.recoverMediaError();
  }else{hls.stopLoad();hls.startLoad(position,true)}
 }
 video.addEventListener('seeking',seeking);const timer=setInterval(tick,interval);
 return{tick,close(){closed=true;clearInterval(timer);attached?.off('hlsFragLoaded',progress);video.removeEventListener('seeking',seeking)}};
}
