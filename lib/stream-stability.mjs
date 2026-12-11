// Keep a stable route smooth without adding delay just because geographic RTT is high.
export const VOICE_QUEUE_BYTES=6144;
export const VOICE_PRESSURE_BYTES=4096;
export function interactivePace(flow,limit=30){
 return {fps:Math.min(limit,flow.scale>=.3?limit:Math.max(16,flow.fps)),height:2160};
}
// Real-time relay traffic shares the uplink with every audio lane. Keep a
// fixed picture size and contain bandwidth spikes before dropping frames.
export function relayVideoCeiling(height){
 return height<=480?620000:height<=720?960000:height<=1080?1380000:height<=1440?2350000:3900000;
}
export function relayBudget(previous={},sample={}){
 const queued=Math.max(0,Number(sample.queued)||0),audioQueued=Math.max(0,Number(sample.audioQueued)||0),voiceQueued=Math.max(0,Number(sample.voiceQueued)||0),now=sample.now??Date.now();let scale=previous.scale??1,clearSince=previous.clearSince??now,holdUntil=previous.holdUntil||0,musicBitrate=previous.musicBitrate||256000;
 if(voiceQueued>VOICE_PRESSURE_BYTES){holdUntil=now+(sample.splitVoice?350:3000);scale=Math.max(.08,scale*.55);clearSince=now;musicBitrate=48000}
 else if(sample.voicePressure){
  if(sample.splitVoice){if(queued>16000)scale=Math.max(.3,scale*.78)}
  else holdUntil=Math.max(holdUntil,now+1500);
  clearSince=now;
 }
 else if(queued>36000||audioQueued>8000){scale=Math.max(.12,scale*(queued>76000||audioQueued>16000?.62:.78));clearSince=now;musicBitrate=audioQueued>16000?64000:128000}
 else if(queued<16000&&audioQueued<2000&&voiceQueued<1000&&now-clearSince>8000){scale=Math.min(1,scale+.035);musicBitrate=Math.min(256000,musicBitrate+32000)}
 else if(queued>=16000||audioQueued>=2000||voiceQueued>=1000)clearSince=now;
 return{scale,clearSince,holdUntil,videoPaused:now<holdUntil,fps:scale<.25?8:scale<.45?12:scale<.8?20:30,musicBitrate,voiceBitrate:64000,cameraBitrate:Math.round(1500000*scale)};
}
export function playoutTarget(previous=.055,jitter=0,music=false){const wanted=music?Math.max(.32,Math.min(.8,.32+jitter*.005)):Math.max(.05,Math.min(.24,.05+jitter*.0025));return wanted>previous?previous*.55+wanted*.45:previous*.97+wanted*.03}
export function scheduleAudio(now,next,target,duration,music=false){const delay=next-now,limit=music?Math.max(.4,target+.15):Math.max(.18,target+.08);if(delay>limit)return{drop:true,next};const at=delay>0?next:now+target,backlog=at-now,rate=backlog>target+.035?Math.min(1.035,1+(backlog-target)*.12):backlog<.025?.99:1;return{drop:false,at,rate,next:at+duration/rate}}
