import {bufferAhead} from './watch-sync.mjs';

// HLS gap repair does not run on a paused element. Our reserve gate deliberately
// pauses during starvation, so it must bridge small, already-buffered timestamp
// holes itself. Never jump across a missing segment or discard an unseen scene.
export function watchGapTarget(video){
 const at=video.currentTime;
 for(let i=0;i<video.buffered.length;i++){
  const start=video.buffered.start(i),end=video.buffered.end(i);
  if(start<=at&&end-at>.08)return null;
  if(start>at&&start-at<=.35&&end-start>=Math.min(2,video.duration-start-.02))return start+.01;
 }
 return null;
}

// A small reserve avoids repeatedly starting on a single decoded frame. This
// gate only affects the video element; it never sends a room control command.
/** @param {HTMLVideoElement} video @param {{onState?:(value:boolean)=>void,isPlaying?:()=>boolean,now?:()=>number}} options */
export function watchStartup(video,{onState=()=>{},isPlaying=()=>true,now=()=>Date.now()}={}){
 let needed=true,target=6,since=0,shown=false,closed=false,strict=false,position=null,repairUntil=0;
 const show=value=>{if(shown!==value){shown=value;onState(value)}};
 const hold=()=>{if(isPlaying()){show(true);if(!video.paused)video.pause()}};
 const reset=()=>{needed=true;target=6;since=0;strict=false;position=null;repairUntil=0};
 const seek=at=>{needed=true;target=6;since=now();strict=true;position=at;if(bufferAhead(video,at)<target)hold()};
 const seeking=()=>{if(now()<repairUntil||position!==null&&Math.abs(position-video.currentTime)<.5)return;seek(video.currentTime)};
 const waiting=()=>{if(!needed){needed=true;target=Math.min(8,target+1);since=now();strict=true}hold()};
 video.addEventListener('loadstart',reset);video.addEventListener('seeking',seeking);video.addEventListener('waiting',waiting);
 return{canPlay(){
  if(closed)return true;if(!needed){show(false);return true}
  if(!since)since=now();
  if(!video.seeking&&isPlaying()&&now()-since>=650){
   const next=watchGapTarget(video);
   if(next!==null){position=next;repairUntil=now()+500;video.currentTime=next;hold();return false}
  }
  // The decoder may align an accepted seek to its timestamp/keyframe boundary.
  // Once settled, use that real position rather than retaining an impossible
  // requested position forever. No new room command is generated.
  if(position!==null&&Math.abs(position-video.currentTime)>.5){
   if(!video.seeking&&video.readyState>=3&&now()-since>=2000&&bufferAhead(video)>=target)position=null;
   else{hold();return false}
  }
  const ahead=bufferAhead(video),remaining=video.duration-video.currentTime;
  const enough=ahead>=target||(Number.isFinite(remaining)&&remaining>0&&ahead>=remaining-.15);
  const initialFallback=(!strict||!Number.isFinite(video.duration))&&now()-since>=8000&&ahead>=1.5;
  if(!video.seeking&&video.readyState>=3&&(enough||initialFallback)){needed=false;position=null;show(false);return true}
  hold();return false;
 },seek,holding:()=>shown,suspend(){show(false)},close(){closed=true;show(false);video.removeEventListener('loadstart',reset);video.removeEventListener('seeking',seeking);video.removeEventListener('waiting',waiting)}};
}
