import{musicQuality,musicBitrate,MUSIC_QUALITIES}from'../lib/music-quality.mjs';
import{recentConnectionLevel}from'../lib/connection-health.mjs';
const order=Object.keys(MUSIC_QUALITIES);
// The selected tier is a user's preference, not a result of a jitter heuristic.
// Actual socket backpressure and WebRTC capacity still bound transmission.
export function listenerQuality(group,level=0,now=Date.now()){
 const requested=musicQuality(group.listenQuality);group.listenTuning={requested,index:order.indexOf(requested)};return requested;
}
export function listenerNetworkHealth(group,now=Date.now()){
 const audio=[group.audio,group.music].filter(s=>s?.readyState===1),rate=musicBitrate(group.listenQuality)/8+16000;
 const queued=Math.max(0,...audio.map(s=>s.bufferedAmount||0)),delay=queued/rate;
 // Playout gaps can be caused by a paused song, slow provider, or a busy CPU.
 // They alone do not establish that the listener's network is bad.
 const measured=Math.max(...audio.map(s=>recentConnectionLevel(s.networkHealth,now)),recentConnectionLevel(group.voice?.networkHealth,now),(group.voice?.bufferedAmount||0)>8192||delay>1.2?3:delay>.6?2:delay>.3?1:0);
 let state=group.listenNetwork||{level:0,badAt:null};
 if(measured<2){state={level:measured,badAt:null}}
 else {state.badAt??=now;state.level=now-state.badAt>=3000?measured:1}
 group.listenNetwork=state;return state.level;
}
export function chooseMusicPacket(group,sender,header){
 if(!header.musicQuality)return true;
 if(!Object.hasOwn(MUSIC_QUALITIES,header.musicQuality))return false;
 group.musicRoutes||=new Map();if(group.musicRoutes.size>512)group.musicRoutes.clear();
 const wanted=group.listenTuning?order[group.listenTuning.index]:musicQuality(group.listenQuality),old=group.musicRoutes.get(sender);
 const sameEpoch=old?.epoch===header.epoch;
 if(header.musicQuality!==wanted&&sameEpoch&&header.musicQuality!==old.quality)return false;
 if(sameEpoch&&header.timestamp<=old.timestamp){if(header.musicQuality===wanted)old.quality=wanted;return false;}
 group.musicRoutes.set(sender,{quality:header.musicQuality,epoch:header.epoch,timestamp:header.timestamp});return true;
}
export function validMusicVariant(header,sender){return !header.musicQuality||header.kind==='audio'&&(header.stream==='music'||header.stream==='mic'&&sender.role==='robot')&&Object.hasOwn(MUSIC_QUALITIES,header.musicQuality)&&Number.isInteger(header.musicBitrate)&&header.musicBitrate>=16000&&header.musicBitrate<=musicBitrate(header.musicQuality)}
