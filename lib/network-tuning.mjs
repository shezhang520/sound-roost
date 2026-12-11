const AUDIO_RESERVE=160000;
export function tuneNetwork(previous={},sample={}){
 const smooth=(old,value,weight=.3)=>Number.isFinite(old)?old*(1-weight)+value*weight:value;
 const jitter=smooth(previous.jitter,Math.max(0,Math.min(500,Number(sample.jitter)||0))),loss=smooth(previous.loss,Math.max(0,Math.min(1,Number(sample.loss)||0)));
 const desired=Math.round(Math.max(40,Math.min(240,45+jitter*2.5+(loss>.03?35:0))));
 const target=Math.round(Number.isFinite(previous.target)?previous.target+(desired-previous.target)*(desired>previous.target?.8:.14):desired);
 const available=Number(sample.available),estimate=Math.max(24000,available*.75),hasEstimate=Number.isFinite(available)&&available>0;
 const budget=hasEstimate?smooth(previous.budget,estimate,estimate<(previous.budget||Infinity)?.85:.2):previous.budget;
 // Video responds immediately. Keep enough capacity for audio through two
 // low estimates on a previously healthy route before suspending a track.
 const audioLowSamples=hasEstimate?(estimate<AUDIO_RESERVE?Math.min(3,(previous.audioLowSamples||0)+1):0):previous.audioLowSamples||0;
 const audioReserve=audioLowSamples>0&&audioLowSamples<3&&(previous.audioReserve||previous.budget>=AUDIO_RESERVE);
 const outgoingLoss=smooth(previous.outgoingLoss,Math.max(0,Math.min(1,Number(sample.remoteLoss)||0)),.45),outgoingJitter=smooth(previous.outgoingJitter,Math.max(0,Math.min(500,Number(sample.remoteJitter)||0)));const stressed=loss>.04||jitter>65||outgoingLoss>.04||outgoingJitter>65;
 // Reserve full speech quality whenever the actual sender budget can carry it.
 return{jitter,loss,outgoingLoss,outgoingJitter,target,budget,audioLowSamples,audioReserve,stressed,mic:64000,music:stressed?128000:256000,system:stressed?128000:256000,fps:stressed?18:30};
}
export function voiceRtpSample(stats,transceiver,previous){
 const matches=(row,track)=>!!row&&(transceiver.mid!=null&&row.mid===transceiver.mid||!!track&&row.trackIdentifier===track.id);
 let inbound,outbound;
 for(const row of stats.values()){
  if(row.kind!=='audio')continue;
  if(row.type==='inbound-rtp'&&matches(row,transceiver.receiver.track))inbound=row;
  if(row.type==='remote-inbound-rtp'){
   const local=stats.get(row.localId);
   if(matches(local)||matches(stats.get(local?.mediaSourceId),transceiver.sender.track))outbound=row;
  }
 }
 const counters=inbound&&{id:inbound.id,received:inbound.packetsReceived||0,lost:Math.max(0,inbound.packetsLost||0),discarded:inbound.packetsDiscarded||0};
 const base=counters&&counters.id===previous?.id?previous:counters;
 const received=Math.max(0,(counters?.received||0)-(base?.received||0)),lost=Math.max(0,(counters?.lost||0)-(base?.lost||0));
 const discarded=Math.min(received,Math.max(0,(counters?.discarded||0)-(base?.discarded||0)));
 return{counters,jitter:received||lost?1000*(inbound.jitter||0):0,loss:(lost+discarded)/(received+lost||1),remoteLoss:outbound?.fractionLost,remoteJitter:(outbound?.jitter||0)*1000};
}
export function allocateMedia(tuning,requested=8000000,active={mic:true,music:true,system:true,camera:false,screen:true}){
 const available=Number.isFinite(tuning.budget)?tuning.budget:requested+2200000;
 let remaining=Math.max(0,(tuning.audioReserve?Math.max(AUDIO_RESERVE,available):available)-12000);
 const mic=active.mic?Math.min(tuning.mic||64000,Math.max(16000,Math.floor(remaining/1.35))):0;
 // Reserve packet/FEC overhead for speech before music, then share the remainder between video tracks.
 remaining=Math.max(0,remaining-mic*1.35);
 const count=Number(!!active.music)+Number(!!active.system),each=count?Math.min(tuning.music||256000,remaining*.85/count):0;
 const requestedMusic=Number.isFinite(active.listenBitrate)?Math.min(active.listenBitrate,320000):tuning.music||256000;const musicRoom=count?remaining*.85/count:0;const music=active.music&&musicRoom>=24000?Math.floor(Math.min(musicRoom,requestedMusic)):0,system=active.system&&each>=24000?Math.floor(each):0;
 remaining=Math.max(0,available-12000-mic*1.35-(music+system)*1.15);
 const lossScale=tuning.outgoingLoss>.04?Math.max(.2,1-tuning.outgoingLoss*3):1;
 const video=remaining>=48000?remaining*lossScale:0;
 const camera=active.camera?Math.min(active.cameraBitrate||1500000,video*(active.screen!==false?.24:1)):0;
 const screen=active.screen!==false?Math.min(requested,video-camera):0;
 return{mic,music,system,screen:Math.floor(screen),camera:Math.floor(camera),videoPaused:video<48000,fps:video<240000?8:tuning.fps||30};
}
export function videoBudget(tuning,requested,active={mic:true,music:true,system:true,camera:false}){return allocateMedia(tuning,requested,{...active,screen:true}).screen}
