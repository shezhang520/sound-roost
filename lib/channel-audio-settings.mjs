/** @typedef {{micMode:'remember'|'on'|'off',lastMic:boolean,musicVolume:number,watchVolume:number,watchMuted:boolean,micVolume:number,receiveVolume:number,noiseLevel:string,voice:Record<string,number>,screen:Record<string,number>,nightVoice:Record<string,number|null>}} ChannelAudioSettings */

/** @type {ChannelAudioSettings} */
export const defaultChannelAudio = {
 micMode:'remember', lastMic:false, musicVolume:.5, watchVolume:1, watchMuted:false,
 micVolume:1, receiveVolume:1, noiseLevel:'medium', voice:{}, screen:{}, nightVoice:{},
};

/** @returns {ChannelAudioSettings} */
export function normalizeChannelAudio(stored={}) {
 const mode=stored.micMode;
 return {
  micMode:mode==='on'||mode==='off'||mode==='remember'?mode:'remember',
  lastMic:typeof stored.lastMic==='boolean'?stored.lastMic:stored.autoMic===true,
  musicVolume:volume(stored.musicVolume,defaultChannelAudio.musicVolume),
  watchVolume:volume(stored.watchVolume,1), watchMuted:stored.watchMuted===true,
  micVolume:volume(stored.micVolume,1,2), receiveVolume:volume(stored.receiveVolume,1),
  noiseLevel:['off','low','medium','high'].includes(stored.noiseLevel)?stored.noiseLevel:'medium',
  voice:mergeLevels({},stored.voice), screen:mergeLevels({},stored.screen),
  nightVoice:mergeLevels({},stored.nightVoice,10),
 };
}

function volume(value,fallback,max=1) {
 return Number.isFinite(value)?Math.max(0,Math.min(max,value)):fallback;
}

function mergeLevels(previous,patch,max=1) {
 if(!patch||typeof patch!=='object')return previous;
 const levels=new Map(Object.entries(previous));
 for(const [key,value] of Object.entries(patch)){
  if(!/^[A-Za-z0-9-][A-Za-z0-9:_-]{0,159}$/.test(key))continue;
  if(max===10&&value===null){levels.delete(key);continue;}
  if(!Number.isFinite(value))continue;
  levels.delete(key);
  levels.set(key,volume(value,1,max));
 }
 return Object.fromEntries([...levels].slice(-512));
}

/** @returns {ChannelAudioSettings} */
export function applyChannelAudio(current,patch) {
 const mode=patch.micMode;
 const noise=patch.noiseLevel;
 return {
  micMode:mode==='on'||mode==='off'||mode==='remember'?mode:typeof patch.autoMic==='boolean'?(patch.autoMic?'on':'off'):current.micMode,
  lastMic:typeof patch.lastMic==='boolean'?patch.lastMic:current.lastMic,
  musicVolume:volume(patch.musicVolume,current.musicVolume),
  watchVolume:volume(patch.watchVolume,current.watchVolume),
  watchMuted:typeof patch.watchMuted==='boolean'?patch.watchMuted:current.watchMuted,
  micVolume:volume(patch.micVolume,current.micVolume,2),
  receiveVolume:volume(patch.receiveVolume,current.receiveVolume),
  noiseLevel:['off','low','medium','high'].includes(noise)?noise:current.noiseLevel,
  voice:mergeLevels(current.voice,patch.voice), screen:mergeLevels(current.screen,patch.screen),
  nightVoice:mergeLevels(current.nightVoice||{},patch.nightVoice,10),
 };
}

/** @param {ChannelAudioSettings} settings */
export function microphoneOnJoin(settings) {
 return settings.micMode==='on'||settings.micMode==='remember'&&settings.lastMic;
}
