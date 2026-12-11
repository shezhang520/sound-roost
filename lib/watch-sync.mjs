// Room timestamps describe the initiator's playback, not a deadline to seek to
// on every poll. Control IDs survive samples so a missed explicit seek is not
// lost. This controller never emits a room command or touches voice playback.
export function watchTarget(w, now) {
 return Math.max(0, w.seconds + (w.playing && !w.buffering ? Math.max(0, (now - w.changed) / 1000) : 0));
}
export function bufferAhead(v, at = v.currentTime) {
 for (let i=0;i<v.buffered.length;i++) if(v.buffered.start(i)<=at+.05 && v.buffered.end(i)>at) return v.buffered.end(i)-at;
 return 0;
}
export function watchSync(video, {getWatch, getOffset=()=>0, isOwner=()=>false, isSwitching=()=>false, canPlay=()=>true, seekTo=value=>{video.currentTime=value}, onBlocked=()=>{}, now=()=>Date.now(), interval=250}) {
 let session='',command='',previous=null,initial=true,closed=false,playing=false,largeSince=0,lastJump=0,lastTick=now();
 const rate=value=>{if(Math.abs(video.playbackRate-value)>.0001)video.playbackRate=value;};
 const play=()=>{if(!video.paused||video.ended||playing)return;playing=true;Promise.resolve(video.play()).catch(onBlocked).finally(()=>playing=false);};
 const seek=value=>{const end=Number.isFinite(video.duration)?Math.max(0,video.duration-.01):value;seekTo(Math.min(end,Math.max(0,value)));rate(1);largeSince=0;lastJump=now();};
 function tick(){
  if(closed)return;const w=getWatch(),clock=now(),elapsed=Math.min(.5,Math.max(0,(clock-lastTick)/1000));lastTick=clock;
  if(!w||video.readyState<1)return;
  const key=w.session||w.url;if(key!==session){session=key;initial=true;command='';previous=null;largeSince=0;rate(1);}
  if(previous&&(Number.isSafeInteger(w.sequence)&&Number.isSafeInteger(previous.sequence)?w.sequence<previous.sequence:w.changed<previous.changed))return;
  // Local quality replacement must not consume an outstanding room command.
  if(isSwitching()){rate(1);return;}
  const token=w.command?.id||'';
  const explicit=!!token&&token!==command;
  const legacy=!token&&previous&&previous.revision!==w.revision&&(previous.playing!==w.playing||Math.abs(w.seconds-watchTarget(previous,w.changed))>4);
  // Loading metadata is not playback. The initiator starts an accepted command
  // at its requested position instead of skipping the time spent downloading.
  // Receivers still follow the initiator's actual sampled timeline.
  const target=isOwner()&&(initial||explicit||legacy)?Math.max(0,w.seconds):watchTarget(w,clock+getOffset());
  if(initial||explicit||legacy){
   if(initial||w.command?.kind==='seek'||legacy||!w.playing||Math.abs(video.currentTime-target)>1)seek(target);
   initial=false;command=token;previous=w;
  } else previous=w;
  if(!w.playing){rate(1);if(!video.paused)video.pause();return;}
  if(!canPlay()){rate(1);if(!video.paused)video.pause();return;}
  play();
  // The initiator is the clock. It must never chase its own delayed samples.
  // During starvation, seeking again throws away useful buffers and repeats
  // downloads. Resume from those frames first, with pitch-preserving correction.
  if(isOwner()||video.paused||video.seeking||video.readyState<3||bufferAhead(video)<2||clock+getOffset()-w.changed>12000){rate(1);largeSince=0;return;}
  const drift=target-video.currentTime;
  if(Math.abs(drift)>8 && bufferAhead(video,target)>=2 && clock-lastJump>8000){
   if(!largeSince)largeSince=clock;
   if(clock-largeSince>=1500){seek(target);return;}
  }else largeSince=0;
  const desired=Math.abs(drift)<.12?1:1+Math.max(-.03,Math.min(.03,drift*.025));
  const step=.012*elapsed;rate(video.playbackRate+Math.max(-step,Math.min(step,desired-video.playbackRate)));
 }
 video.preservesPitch=true;
 const reload=()=>{initial=true;largeSince=0;rate(1);};
 video.addEventListener('loadstart',reload);
 const events=['loadedmetadata','canplay','playing'];for(const event of events)video.addEventListener(event,tick);
 const timer=setInterval(tick,interval);tick();
 return{tick,close(){closed=true;clearInterval(timer);video.removeEventListener('loadstart',reload);for(const event of events)video.removeEventListener(event,tick);rate(1);}};
}
