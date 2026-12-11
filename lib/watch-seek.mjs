import {bufferAhead} from './watch-sync.mjs';

// Only call this after an accepted room command (or local sync correction).
// Retarget both HLS audio and video before letting the element resume. No room
// state, track grants, microphone, or source credentials are modified here.
/** @param {HTMLVideoElement} video @param {number} seconds @param {{hls?:any,gate?:any,preloader?:any,warmer?:any}} options */
export function focusWatchSeek(video,seconds,{hls=null,gate=null,preloader=null,warmer=null}={}){
 const end=Number.isFinite(video.duration)?Math.max(0,video.duration-.01):seconds;
 const target=Math.min(end,Math.max(0,seconds));
 if(!Number.isFinite(target))return;
 const moved=Math.abs(video.currentTime-target)>.35;
 if(moved){
  preloader?.focus();warmer?.interrupt();gate?.seek(target);
  const refill=bufferAhead(video,target)<6;
  if(refill)hls?.stopLoad();
  video.currentTime=target;
  if(refill)hls?.startLoad(target,true);
 }else if(Math.abs(video.currentTime-target)>.005)video.currentTime=target;
}
