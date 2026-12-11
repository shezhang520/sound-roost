import {useCallback,useEffect,useRef,useState} from 'react';
import {applyChannelAudio,defaultChannelAudio,microphoneOnJoin,normalizeChannelAudio,type ChannelAudioSettings} from '../lib/channel-audio-settings.mjs';

type AudioKind='voice'|'screen';
type Patch=Partial<ChannelAudioSettings>;
type Save=(request:{account:string,patch?:Patch})=>Promise<{settings:(Patch&{autoMic?:boolean})|null}>;
type Profile={account:string,settings:ChannelAudioSettings};
const empty={account:'',settings:defaultChannelAudio};
const storageKey=(account:string)=>'tp_channel_audio:'+account;
const identityKey=(identity?:string)=>identity&&/^[A-Za-z0-9_-]{32,140}$/.test(identity)?'key:'+identity:'';
function saveNative(){return (window.tongpin as {channelAudioPrefs?:Save}|undefined)?.channelAudioPrefs}

function readCached(account:string){
 try{return JSON.parse(localStorage.getItem(storageKey(account))||'null')||{}}catch{return {}}
}

function combine(previous:Patch|undefined,patch:Patch):Patch{
 return {...previous,...patch,
  ...(patch.voice?{voice:{...previous?.voice,...patch.voice}}:{}),
  ...(patch.screen?{screen:{...previous?.screen,...patch.screen}}:{}),
  ...(patch.nightVoice?{nightVoice:{...previous?.nightVoice,...patch.nightVoice}}:{}),
 };
}

function legacyAudio(account:string):Patch{
 try{
  const migrated=localStorage.getItem('tp_channel_audio_legacy');
  if(migrated&&migrated!==account)return {};
  const watch=JSON.parse(localStorage.getItem('tp_watch_audio')||'null');
  const number=(key:string)=>{const value=localStorage.getItem(key);return value===null?undefined:Number(value)};
  return {
   micVolume:number('tp_mic_volume'),receiveVolume:number('tp_receive_volume'),noiseLevel:localStorage.getItem('tp_noise_level')||undefined,
   watchVolume:watch?.volume,watchMuted:watch?.muted,
   voice:JSON.parse(localStorage.getItem('tp_member_volumes')||'{}'),screen:JSON.parse(localStorage.getItem('tp_share_volumes')||'{}'),
  };
 }catch{return {}}
}

export function useChannelAudio(account:string){
 const [view,setView]=useState<Profile>(empty);
 const state=useRef<Profile>(empty);
 const nativeOwner=useRef('');
 const loading=useRef<{owner:string,promise:Promise<Profile>,changes:Patch}|null>(null);
 const pending=useRef(new Map<string,Patch>()),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const write=useRef(Promise.resolve());
 const flush=useCallback(()=>{
  clearTimeout(timer.current);timer.current=undefined;
  const save=saveNative();
  for(const [owner,patch] of pending.current){
   if(!save)break;
   write.current=write.current.then(()=>save({account:owner,patch})).then(()=>{},()=>{});
  }
  pending.current.clear();
  return write.current;
 },[]);
 const cache=useCallback((next:Profile)=>{
  try{localStorage.setItem(storageKey(next.account),JSON.stringify(next.settings))}catch{}
 },[]);
 const load=useCallback((owner:string)=>{
  if(!owner)return Promise.resolve(empty);
  const save=saveNative();
  if(state.current.account===owner){
   if(loading.current?.owner===owner)return loading.current.promise;
   if(!save||nativeOwner.current===owner)return Promise.resolve(state.current);
  }else nativeOwner.current='';
  const initial=readCached(owner),legacy=legacyAudio(owner),settings=normalizeChannelAudio({...legacy,...initial});
  const profile={account:owner,settings};state.current=profile;setView(profile);
  if(!save)return Promise.resolve(profile);
  // A late native reply cannot replace a user's change or a different account.
  const promise:Promise<Profile>=flush().then(()=>save({account:owner})).then(({settings:stored})=>{
   const inflight=loading.current;
   if(!inflight||inflight.promise!==promise||state.current.account!==owner)return profile;
   const baseline=stored?normalizeChannelAudio({...legacy,...initial,...stored}):profile.settings;
   const next={account:owner,settings:applyChannelAudio(baseline,inflight.changes)};
   nativeOwner.current=owner;
   state.current=next;setView(next);cache(next);
   try{if(!localStorage.getItem('tp_channel_audio_legacy'))localStorage.setItem('tp_channel_audio_legacy',owner)}catch{}
   if(!stored||!stored.micMode)write.current=write.current.then(()=>save({account:owner,patch:next.settings})).then(()=>{},()=>{});
   return next;
  }).catch(()=>state.current.account===owner?state.current:profile).finally(()=>{
   if(loading.current?.promise===promise)loading.current=null;
  });
  loading.current={owner,promise,changes:{}};return promise;
 },[cache,flush]);
 useEffect(()=>{
  if(!account){state.current=empty;nativeOwner.current='';loading.current=null;setView(empty);return;}
  const restore=()=>{void load(account)};
  restore();
  window.addEventListener('tongpin-desktop-bridge-ready',restore);
  return()=>window.removeEventListener('tongpin-desktop-bridge-ready',restore);
 },[account,load]);
 useEffect(()=>{
  const finish=()=>{void flush()};
  const commitRange=(event:Event)=>{if(event.target instanceof HTMLInputElement&&event.target.type==='range')finish()};
  window.addEventListener('pagehide',finish);
  window.addEventListener('change',commitRange);
  return()=>{window.removeEventListener('pagehide',finish);window.removeEventListener('change',commitRange);finish()};
 },[flush]);

 function change(patch:Patch,immediate=false){
  if(!account||state.current.account!==account)return;
  const next={account,settings:applyChannelAudio(state.current.settings,patch)};
  state.current=next;setView(next);cache(next);
  if(loading.current?.owner===account)loading.current.changes=combine(loading.current.changes,patch);
  if(!saveNative())return;
  pending.current.set(account,combine(pending.current.get(account),patch));
  clearTimeout(timer.current);
  if(immediate)return flush();
  timer.current=setTimeout(()=>void flush(),160);
 }
 const settings=view.account===account?view.settings:defaultChannelAudio;
 function nightLevel(id:string,identity?:string){
  const value=settings.nightVoice[id]??settings.nightVoice[identityKey(identity)];
  return typeof value==='number'?value:undefined;
 }
 function setNightLevel(id:string,value:number|null,identity?:string){
  if(value!==null&&!Number.isFinite(value))return;
  const key=identityKey(identity);
  change({nightVoice:{[id]:value,...(key?{[key]:value}:{})}});
 }
 return{
  settings,load,change,flush,nightLevel,setNightLevel,
  current:()=>state.current.settings,
  autoMicEnabled:(owner=account)=>!!owner&&state.current.account===owner&&microphoneOnJoin(state.current.settings),
  level:(kind:AudioKind,id:string,identity?:string)=>{
   const value=settings[kind][id]??settings[kind][identityKey(identity)];
   return Number.isFinite(value)?value:1;
  },
  setLevel:(kind:AudioKind,id:string,value:number,identity?:string)=>{
   if(!Number.isFinite(value))return;
   const key=identityKey(identity);
   change({[kind]:{[id]:value,...(key?{[key]:value}:{})}});
  },
 };
}
