'use client';

import {useEffect,useRef,useState} from 'react';
import {Mic,MicOff,Phone,PhoneOff,Radio} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';

type CallRow={id:string,key:string,incoming:boolean,name:string,status:string,expires:number,signal:RTCSessionDescriptionInit|null};
type Phase='ringing'|'connecting'|'connected'|'recovering';
type Session={
 row:CallRow,phase:Phase,pc?:RTCPeerConnection,local?:MediaStream,remote?:MediaStream,
 muted:boolean,running:boolean,active:boolean,deadline?:ReturnType<typeof setTimeout>,
 signalSent?:boolean,remoteSet?:boolean,description?:RTCSessionDescriptionInit
};
type Options={account:string,service:string,enabled:boolean,acquire:()=>Promise<MediaStream>,ice:()=>RTCIceServer[],onActive:(active:boolean)=>void,onError:(message:string)=>void};
const rpc=(action:string,values:Record<string,unknown>={})=>(window.tongpin as any).friendsCall({action,...values});
const open=(row:CallRow)=>row.status==='ringing'||row.status==='accepted';

function gather(pc:RTCPeerConnection){
 if(pc.iceGatheringState==='complete')return Promise.resolve();
 return new Promise<void>(resolve=>{
  const finish=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve()};
  const check=()=>{if(pc.iceGatheringState==='complete'||pc.signalingState==='closed')finish()};
  const timer=setTimeout(finish,4200);
  pc.addEventListener('icegatheringstatechange',check);
 });
}

export function useFriendCall(options:Options){
 const live=useRef<Session|null>(null),latest=useRef(options),epoch=useRef(0),starting=useRef(false),ignored=useRef(new Set<string>());
 latest.current=options;
 const [snapshot,setSnapshot]=useState<Session|null>(null),[busy,setBusy]=useState(false);
 function publish(s:Session){if(live.current===s)setSnapshot({...s})}
 function forget(notice?:string){
  const s=live.current;
  if(!s)return;
  live.current=null;epoch.current++;ignored.current.add(s.row.id);
  while(ignored.current.size>20)ignored.current.delete(ignored.current.values().next().value!);
  clearTimeout(s.deadline);
  s.pc?.close();s.local?.getTracks().forEach(track=>track.stop());
  if(s.active)latest.current.onActive(false);
  setSnapshot(null);
  if(notice)latest.current.onError(t(notice));
 }
 function finish(notice?:string){
  const id=live.current?.row.id;
  forget(notice);
  if(id)void rpc('end',{id}).catch(()=>{});
 }
 function deadline(s:Session,ms:number,message:string){
  clearTimeout(s.deadline);
  s.deadline=setTimeout(()=>{if(live.current===s)finish(message)},ms);
 }
 function init(row:CallRow){
  const s:Session={row,phase:'ringing',muted:false,running:false,active:false};
  live.current=s;
  deadline(s,Math.max(0,row.expires-Date.now())+800,'好友呼叫已超时');
  publish(s);
  return s;
 }
 async function negotiate(s:Session){
  if(s.running)return;
  s.running=true;
  try{
   if(!s.pc){
    if(typeof RTCPeerConnection==='undefined')throw Error(t('当前环境不支持好友直连语音'));
    const pc=s.pc=new RTCPeerConnection({iceServers:latest.current.ice()});
    pc.ontrack=event=>{s.remote=event.streams[0]||new MediaStream([event.track]);publish(s)};
    pc.onconnectionstatechange=()=>{
     if(live.current!==s)return;
     if(pc.connectionState==='connected'){
      clearTimeout(s.deadline);s.phase='connected';publish(s);
     }else if(pc.connectionState==='disconnected'&&s.phase==='connected'){
      s.phase='recovering';publish(s);deadline(s,14000,'好友直连已中断');
     }else if(pc.connectionState==='failed')finish('当前网络无法建立好友直连');
    };
    const stream=await latest.current.acquire();
    if(live.current!==s){stream.getTracks().forEach(track=>track.stop());return}
    s.local=stream;
    for(const track of stream.getAudioTracks())pc.addTrack(track,stream);
   }
   const pc=s.pc, signal=s.row.signal;
   if(s.row.incoming&&!s.remoteSet){
    if(!signal)return;
    await pc.setRemoteDescription(signal);s.remoteSet=true;
   }
   if(!s.description){
    const description=s.row.incoming?await pc.createAnswer():await pc.createOffer();
    await pc.setLocalDescription(description);await gather(pc);
    if(live.current!==s)return;
    const local=pc.localDescription;
    if(!local)throw Error(t('无法准备好友语音信令'));
    s.description={type:local.type,sdp:local.sdp};
   }
   if(!s.signalSent){
    try{await rpc('signal',{id:s.row.id,key:s.row.key,...s.description});s.signalSent=true}
    catch{ return } // The next poll retries the identical description after a transient failure.
   }
   if(!s.row.incoming&&!s.remoteSet&&s.row.signal&&live.current===s){
    await pc.setRemoteDescription(s.row.signal);s.remoteSet=true;
   }
  }catch(error){if(live.current===s)finish((error as Error).message)}
  finally{s.running=false}
 }
 function apply(rows:CallRow[]){
  let s=live.current;
  if(!s){
   const incoming=rows.find(row=>row.incoming&&row.status==='ringing'&&!ignored.current.has(row.id));
   if(incoming&&!starting.current)init(incoming);
   return;
  }
  const next=rows.find(row=>row.id===s!.row.id);
  if(!next||!open(next)){
   forget(next?.status==='declined'?'好友拒绝了通话':next?.status==='missed'?'好友呼叫已超时':'好友通话已结束');
   return;
  }
  if(s.row.status==='accepted'&&next.status==='ringing')return;
  s.row=next;
  if(next.status==='accepted'){
   if(!s.active){
    s.active=true;s.phase='connecting';latest.current.onActive(true);
    deadline(s,28000,'当前网络无法建立好友直连');
   }
   void negotiate(s);
  }
  publish(s);
 }
 useEffect(()=>{
  if(!options.enabled)return;
  let stopped=false,timer:ReturnType<typeof setTimeout>;
  async function poll(){
   const token=epoch.current;
   try{
    const value=await rpc('list');
    if(!stopped&&token===epoch.current&&!starting.current)apply(value.calls);
   }catch{}finally{if(!stopped)timer=setTimeout(poll,live.current?1100:2700)}
  }
  void poll();
  return()=>{stopped=true;epoch.current++;clearTimeout(timer);finish()};
 },[options.account,options.service,options.enabled]);
 async function call(friend:{key:string}){
  if(!options.enabled||starting.current||live.current)return;
  starting.current=true;setBusy(true);
  const token=++epoch.current;
  try{
   const value=await rpc('start',{key:friend.key}),row=value.calls.find((row:CallRow)=>row.id===value.id);
   if(!row)throw Error(t('未收到好友通话确认'));
   if(token!==epoch.current){void rpc('end',{id:row.id}).catch(()=>{});return}
   init(row);
  }catch(error){if(token===epoch.current)options.onError((error as Error).message)}
  finally{starting.current=false;setBusy(false)}
 }
 async function reply(accept:boolean){
  const s=live.current;
  if(!s?.row.incoming||s.row.status!=='ringing'||starting.current)return;
  starting.current=true;setBusy(true);const token=++epoch.current;
  try{
   const value=await rpc('reply',{id:s.row.id,key:s.row.key,accept});
   if(token!==epoch.current)return;
   if(accept)apply(value.calls);else forget();
  }catch(error){if(token===epoch.current)options.onError((error as Error).message)}
  finally{starting.current=false;setBusy(false)}
 }
 function toggleMute(){
  const s=live.current;if(!s?.local)return;
  s.muted=!s.muted;s.local.getAudioTracks().forEach(track=>{track.enabled=!s.muted});publish(s);
 }
 return {snapshot,busy,call,reply,hangUp:()=>finish(),toggleMute};
}

export function FriendCallDock({control,volume,output}:{control:ReturnType<typeof useFriendCall>,volume:number,output:string}){
 const s=control.snapshot,audio=useRef<HTMLAudioElement>(null);
 useEffect(()=>{if(audio.current){audio.current.srcObject=s?.remote||null;if(s?.remote)void audio.current.play().catch(()=>{})}},[s?.remote]);
 useEffect(()=>{if(audio.current)audio.current.volume=Math.max(0,Math.min(1,volume))},[volume,s?.row.id]);
 useEffect(()=>{const element=audio.current as (HTMLAudioElement&{setSinkId?:(id:string)=>Promise<void>})|null;if(element?.setSinkId)void element.setSinkId(output||'').catch(()=>{})},[output,s?.row.id]);
 if(!s)return null;
 const ringing=s.phase==='ringing',incoming=ringing&&s.row.incoming;
 const label=ringing?(incoming?'邀请你进行 P2P 语音通话':'正在等待好友接听…'):s.phase==='connected'?'P2P 语音已接通':s.phase==='recovering'?'好友语音正在恢复…':'正在建立 P2P 直连…';
 return <section className="friend-call-dock" aria-label={t('好友语音通话')}>
  <audio ref={audio} autoPlay playsInline/>
  <span className="friend-call-icon">{s.phase==='connecting'||s.phase==='recovering'?<LoadingRing size={21}/>:<Radio size={21}/>}</span>
  <div role="status"><strong>{s.row.name}</strong><small>{t(label)}</small></div>
  {incoming?<button className="button small" disabled={control.busy} onClick={()=>void control.reply(true)}><Phone size={15}/>{t('接听')}</button>:!ringing&&<button className="icon-btn" aria-label={t(s.muted?'取消静音':'通话静音')} disabled={!s.local} onClick={control.toggleMute}>{s.muted?<MicOff size={17}/>:<Mic size={17}/>}</button>}
  <button className="icon-btn friend-call-end" aria-label={t(incoming?'拒接':'挂断')} onClick={()=>incoming?void control.reply(false):control.hangUp()}><PhoneOff size={17}/></button>
 </section>;
}
