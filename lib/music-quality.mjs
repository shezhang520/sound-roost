// Listening preferences describe the wire encoding, never an invented source codec.
export const MUSIC_QUALITIES=Object.freeze({
 eco:{label:'流畅音质',badge:'流畅',bitrate:64000},
 standard:{label:'标准音质',badge:'标准',bitrate:128000},
 hq:{label:'HQ 高品质',badge:'HQ',bitrate:256000},
 sq:{label:'SQ 高保真',badge:'SQ',bitrate:320000}
});
export const musicQuality=value=>Object.hasOwn(MUSIC_QUALITIES,value)?value:'hq';
export const musicBitrate=value=>MUSIC_QUALITIES[musicQuality(value)].bitrate;
export function savedMusicQuality(){try{return musicQuality(localStorage.getItem('tp_listen_quality'))}catch{return'hq'}}
export function musicEncoding(bitrate){return{codec:'opus',sampleRate:48000,numberOfChannels:2,bitrate,bitrateMode:'variable'}}
export function musicQueueBytes(rate=56000,seconds=.8){return Math.min(256000,Math.max(24000,Math.ceil(rate*seconds)))}
export function musicSelectionState(requested,status,started){
 if(!status||!Number.isFinite(status.at)||status.at<started)return 'waiting';
 return status.quality===requested&&status.bitrate>=musicBitrate(requested)*.95?'applied':'limited';
}
export class MusicQualityNotice{
 constructor(){this.badAt=null;this.goodAt=null;this.lastShown=-Infinity;this.notified=false}
 sample(requested,status,now){
  const poor=musicBitrate(requested)>128000&&status&&now-status.at<6000&&(status.networkLevel>=2||Number.isFinite(status.bitrate)&&status.bitrate<musicBitrate(requested)*.85);
  if(!poor){this.badAt=null;this.goodAt??=now;if(now-this.goodAt>=20000)this.notified=false;return false}
  this.goodAt=null;this.badAt??=now;
  if(!this.notified&&now-this.badAt>=6000&&now-this.lastShown>=120000){this.notified=true;this.lastShown=now;return true}return false;
 }
}
// Encoder streams share a clock and epoch, so changing a listener's stream does
// not clear their audio buffer. Only requested tiers consume an encoder.
export class MusicEncoders{
 constructor(output,error){this.output=output;this.error=error;this.encoders=new Map();this.setProfiles(null)}
 setProfiles(profiles){const wanted=Array.isArray(profiles)?[...new Set(profiles.filter(v=>Object.hasOwn(MUSIC_QUALITIES,v)))].slice(0,4):['legacy'];for(const[key,state]of this.encoders)if(!wanted.includes(key)){state.encoder.close();this.encoders.delete(key)}for(const key of wanted)if(!this.encoders.has(key)){const bitrate=key==='legacy'?128000:musicBitrate(key),config=musicEncoding(bitrate),state={config,encoder:null};state.encoder=new AudioEncoder({output:(chunk,meta)=>this.output(key,chunk,meta.decoderConfig||state.config,state.config.bitrate),error:this.error});state.encoder.configure(config);this.encoders.set(key,state)}this.setBudget(this.budget)}
 // Only actual sender-uplink pressure limits all variants together. A slow
 // listener is handled by the host independently, without reducing other tiers.
 setBudget(total=Infinity){this.budget=total;const streams=[...this.encoders].filter(([key])=>key!=='legacy'),nominal=streams.reduce((sum,[key])=>sum+musicBitrate(key),0),scale=Math.min(1,total/(nominal||1));for(const[key,state]of streams){const bitrate=Math.max(16000,Math.round(musicBitrate(key)*scale/1000)*1000);if(state.config.bitrate!==bitrate){state.config=musicEncoding(bitrate);state.encoder.configure(state.config)}}}
 legacyRate(bitrate){const state=this.encoders.get('legacy');if(state&&state.config.bitrate!==bitrate){state.config=musicEncoding(bitrate);state.encoder.configure(state.config)}}
 get wireRate(){return [...this.encoders.values()].reduce((sum,v)=>sum+v.config.bitrate/8+16000,0)}
 get queued(){return Math.max(0,...[...this.encoders.values()].map(v=>v.encoder.encodeQueueSize))}
 encode(audio){for(const state of this.encoders.values())if(state.encoder.state==='configured')state.encoder.encode(audio)}
 reset(){for(const state of this.encoders.values()){state.encoder.reset();state.encoder.configure(state.config)}}
 close(){for(const state of this.encoders.values())if(state.encoder.state!=='closed')state.encoder.close();this.encoders.clear()}
}
