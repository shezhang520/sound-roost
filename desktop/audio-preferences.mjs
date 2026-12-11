import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import path from 'node:path';
import {applyChannelAudio,microphoneOnJoin,normalizeChannelAudio} from '../lib/channel-audio-settings.mjs';
const valid=value=>value&&/^[a-f0-9]{64}$/.test(value.key)&&typeof value.name==='string';
export class AudioPreferences {
 constructor(dataDir){this.file=path.join(dataDir,'desktop-audio.json');try{const data=JSON.parse(readFileSync(this.file,'utf8'));this.blocked=Array.isArray(data.blocked)?data.blocked.filter(valid).slice(0,256):[]}catch{this.blocked=[]}}
 list(){return this.blocked.map(value=>({...value}))}
 configure({blocked}={}){if(!Array.isArray(blocked)||blocked.length>256||blocked.some(value=>!valid(value)))throw Error('屏蔽应用列表无效，请刷新后重试');const list=[...new Map(blocked.map(value=>[value.key,{key:value.key,name:value.name.slice(0,100)}])).values()];writeFileSync(this.file+'.tmp',JSON.stringify({blocked:list}),'utf8');renameSync(this.file+'.tmp',this.file);this.blocked=list;return{blocked:this.list(),applies:'next-capture'}}
}

export function channelAudioPreferences(db,account,patch){
 db.exec('CREATE TABLE IF NOT EXISTS local_channel_audio(user_id TEXT PRIMARY KEY, preferences TEXT NOT NULL)');
 const stored=db.prepare('SELECT preferences FROM local_channel_audio WHERE user_id=?').get(account);
 let previous;
 try{previous=stored?JSON.parse(stored.preferences):null}catch{previous=null}
 if(!patch)return previous;
 const next=applyChannelAudio(normalizeChannelAudio(previous||{}),patch);
 // Older clients can still read the effective setting if the user downgrades.
 const settings={...next,autoMic:microphoneOnJoin(next)};
 db.prepare('INSERT INTO local_channel_audio VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET preferences=excluded.preferences').run(account,JSON.stringify(settings));
 return settings;
}
