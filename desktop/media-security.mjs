export const MEDIA_BITS={mic:1,audio:2,camera:4,screen:8,music:16};
export function mediaPacket(raw,peer){
 try{if(raw.length<5||raw.length>2*1024*1024)return null;const n=raw.readUInt32BE(0);if(n<2||n>8192||n+4>=raw.length)return null;const header=JSON.parse(raw.subarray(4,n+4)),cfg=header.config;
 if(header.peer!==peer||!['mic','system','screen','music','camera'].includes(header.stream)||!['key','delta'].includes(header.type)||!Number.isSafeInteger(header.timestamp)||header.timestamp< -100000||!Number.isFinite(header.duration)||header.duration<0||header.duration>1000000||!/^[-a-f0-9]{36}$/.test(header.epoch||''))return null;
 if(['screen','camera'].includes(header.stream)){if(header.kind!=='video'||cfg?.codec!=='vp8'||!Number.isInteger(cfg.codedWidth)||!Number.isInteger(cfg.codedHeight)||cfg.codedWidth<2||cfg.codedHeight<2||cfg.codedWidth>4096||cfg.codedHeight>2160)return null}
 else if(header.kind!=='audio'||cfg?.codec!=='opus'||cfg.sampleRate!==48000||![1,2].includes(cfg.numberOfChannels)||cfg.description&&(!Array.isArray(cfg.description)||cfg.description.length>512||cfg.description.some(v=>!Number.isInteger(v)||v<0||v>255)))return null;
 return header}catch{return null}
}
export function blockedStream(locks,stream){return!!(locks&({mic:1,system:8,screen:8,camera:4,music:16}[stream]||0))}
