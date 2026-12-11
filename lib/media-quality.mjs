export const VIDEO_PROFILES={'480':{height:480,bitrate:1400000},'720':{height:720,bitrate:3500000},'1080':{height:1080,bitrate:8000000},'1440':{height:1440,bitrate:14000000},'2160':{height:2160,bitrate:24000000}};
const cameraRates={'480':800000,'720':1800000,'1080':3400000};
export const liveStreams=['screen','camera'];
export const liveOptions=stream=>Object.keys(stream==='camera'?cameraRates:VIDEO_PROFILES);
export const defaultLiveQuality=stream=>stream==='camera'?'720':'1080';
export const validLiveQuality=(stream,value)=>liveStreams.includes(stream)&&typeof value==='string'&&Object.hasOwn(stream==='camera'?cameraRates:VIDEO_PROFILES,value);
export function liveViewRequest(data){
 if(!data||typeof data!=='object'||Object.keys(data).length!==1)return null;
 if(validLiveQuality('screen',data.viewQuality))return{stream:'screen',quality:data.viewQuality};
 if(validLiveQuality('camera',data.viewCameraQuality))return{stream:'camera',quality:data.viewCameraQuality};
 return null;
}
export function liveProfile(stream,value,sourceHeight=2160){
 if(!validLiveQuality(stream,value))value=defaultLiveQuality(stream);
 const result=profile(value,sourceHeight);
 if(stream==='camera')result.bitrate=cameraRates[value];
 return result;
}
// Common selections each have their own stream. Bound rare multi-tier screen
// demand to three encoders so it cannot starve the voice thread.
export function liveProfileSet(values){
 const sorted=[...new Set(values)].sort((a,b)=>Number(a)-Number(b));
 return sorted.length>3?[sorted[0],sorted[Math.floor((sorted.length-1)/2)],sorted.at(-1)]:sorted;
}
export function availableLiveQuality(requested,profiles){
 return profiles.findLast(value=>Number(value)<=Number(requested))||profiles[0];
}
export function profile(value='1080',sourceHeight=2160){const preset=VIDEO_PROFILES[value]||VIDEO_PROFILES['1080'];return{...preset,height:Math.min(preset.height,sourceHeight)}}
export function stereoDescription(description){const sections=description.sdp.split(/(?=^m=)/m);let audio=0;return{type:description.type,sdp:sections.map(section=>{if(!section.startsWith('m=audio'))return section;const index=audio++;const match=section.match(/^a=rtpmap:(\d+) opus\/48000\/2\r?$/mi);if(!match)return section;const id=match[1],pattern=new RegExp('^a=fmtp:'+id+' (.*)\\r?$','m'),old=section.match(pattern),params=Object.fromEntries((old?.[1]||'').trim().split(';').map(s=>s.trim().split('=')).filter(p=>p[0]));Object.assign(params,index===0?{maxaveragebitrate:'64000',useinbandfec:'1',usedtx:'1'}:{stereo:'1','sprop-stereo':'1',maxaveragebitrate:index===2?'320000':'256000',maxplaybackrate:'48000','sprop-maxcapturerate':'48000',useinbandfec:'1',usedtx:'0'});const line='a=fmtp:'+id+' '+Object.entries(params).map(([k,v])=>k+'='+v).join(';');return old?section.replace(pattern,line+'\r'):section.replace(match[0],match[0]+'\n'+line+'\r')}).join('')}}
