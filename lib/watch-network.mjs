import {VOICE_PRESSURE_BYTES} from './stream-stability.mjs';

// Read existing media health without changing speech encoders or collecting
// another set of WebRTC statistics. Loss is a fraction; jitter is milliseconds.
export function watchNetworkSample(rtc,now=performance.now(),{localHost=false}={}){
 // A relay ping is timed by the UI thread. Video decoding or a background tab
 // can delay its callback without a slower network. Wait for a fresh pong after
 // the existing busy interval; actual queues/loss and native RTC stats still win.
 // A host's relay pong is a localhost scheduler measurement, not an Internet
 // capacity measurement. Actual peer RTC statistics and voice queues still win.
 let rttReliable=!localHost&&(!rtc||!(now<(rtc.uiBusyUntil||0)||(rtc.uiBusyUntil||0)>(rtc.lastPong||0)));
 let jitter=0,loss=0,rtt=rttReliable?rtc?.rtt??null:null;
 for(const link of rtc?.direct?.links?.values?.()||[])if(link.ready){const t=link.tuning||{};jitter=Math.max(jitter,t.jitter||0,t.outgoingJitter||0);loss=Math.max(loss,t.loss||0,t.outgoingLoss||0);if(Number.isFinite(link.rtt)){rtt=Math.max(rtt||0,link.rtt);rttReliable=true}}
 for(const d of rtc?.decoders?.values?.()||[])if(d.voice&&now-d.lastArrival<2500&&now>=(rtc.uiBusyUntil||0))jitter=Math.max(jitter,d.jitter||0);
 const queued=Math.max(rtc?.voiceQueue?.()??rtc?.actualQueue?.('voice',rtc.voiceWS)??0,rtc?.voiceUnderPressure?.()?VOICE_PRESSURE_BYTES+1:0);
 return{rtt,rttReliable,jitter,loss,queued};
}
/** @param {{getHealth?:()=>any,getLatency?:()=>number|null,now?:()=>number}} options */
export function watchLoadPolicy({getHealth=()=>({}),getLatency=()=>null,now=()=>Date.now()}={}){
 let samples=[],until=0;
 return{sample(){
  const h=getHealth()||{},at=now(),rtt=h.rttReliable===false?null:h.rtt??getLatency();
  samples=samples.filter(s=>at-s.at<60000);if(Number.isFinite(rtt)&&rtt>=0)samples.push({at,rtt});
  const baseline=samples.length?Math.min(...samples.map(s=>s.rtt)):null;
  // The channel's control ping is not the video source's throughput. A mapped
  // server can be far away (or have slow control callbacks) while voice and the
  // local source download are healthy. RTT remains diagnostic only, on every
  // transport. Only observed media trouble may trigger the voice-priority hold.
  if((h.jitter||0)>35||(h.loss||0)>.02||(h.queued||0)>VOICE_PRESSURE_BYTES)until=at+8000;
  return{...h,rtt,baseline,congested:at<until};
 },mode(ahead=0){const h=this.sample();return h.congested?'voice':globalThis.navigator?.connection?.saveData?'normal':ahead<24?'burst':'normal'}};
}
