'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,Pause,Play,RotateCcw} from 'lucide-react';
import {bilibiliMaxSeconds,bilibiliPlayerURL,bilibiliRoomSeconds,bilibiliVideo} from '../../lib/watch-bilibili.mjs';
import {tr as t} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';

type Command='play'|'pause'|'seek';
type RoomPlayback={url:string;seconds:number;playing:boolean;changed:number;startsAt?:number;session?:string;command?:{id:string}};

export function BilibiliWatch({watch,owner,offset,onControl,onError}:{watch:RoomPlayback;owner:boolean;offset:number;onControl:(kind:Command,seconds:number)=>Promise<void>;onError:(message:string)=>void}){
 const clock=useRef(offset);clock.current=offset;
 const [frame,setFrame]=useState<{src:string;reload:number}|null>(null),[wait,setWait]=useState(0);
 const [position,setPosition]=useState(''),[busy,setBusy]=useState(false);
 const {url,seconds,playing,changed,startsAt,session,command}=watch;
 const video=bilibiliVideo(url);

 useEffect(()=>{
  const target=bilibiliVideo(url);
  if(!target)return;
  const load=()=>{
   const now=Date.now()+clock.current;
   const delay=playing?Math.max(0,(startsAt??changed)-now):0;
   setWait(Math.ceil(delay/1000));
   if(delay>0){setFrame(null);timer=window.setTimeout(load,Math.min(delay,200));return}
   const current=bilibiliRoomSeconds({seconds,playing,changed,startsAt},now);
   setFrame(previous=>({src:bilibiliPlayerURL(target,current,playing),reload:(previous?.reload??0)+1}));
  };
  let timer:number|undefined;
  load();
  return()=>clearTimeout(timer);
 },[url,seconds,playing,changed,startsAt,session,command?.id]);

 if(!video)return null;
 const resync=()=>{
  const seconds=bilibiliRoomSeconds(watch,Date.now()+clock.current);
  const src=bilibiliPlayerURL(video,seconds,playing);
  setFrame(previous=>({src,reload:(previous?.reload??0)+1}));
 };
 const control=async(kind:Command,seconds:number)=>{
  setBusy(true);
  try{await onControl(kind,seconds)}catch(error){onError((error as Error).message)}finally{setBusy(false)}
 };

 return <section className="watch-external" aria-label={t('B 站官方播放器')}>
  <div className="watch-external-stage">
   {frame?<iframe key={frame.reload} src={frame.src} title={t('B 站官方播放器')} allow="autoplay; fullscreen" allowFullScreen
    sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="strict-origin-when-cross-origin"/>:
    <span className="watch-external-wait" role="status"><LoadingRing size={26}/>{wait?t('房间将在 {0} 秒后播放',wait):t('正在准备播放器…')}</span>}
  </div>
  <div className="watch-external-actions">
   <button className="button outline small" type="button" disabled={!frame} onClick={resync}><RotateCcw size={15}/>{t('对齐房间进度')}</button>
   <a className="button outline small" href={video.url} target="_blank" rel="noopener noreferrer">{t('前往 B 站')}<ArrowUpRight size={15}/></a>
  </div>
  {owner&&<form className="watch-external-controls" onSubmit={event=>{event.preventDefault();void control('seek',Number(position))}}>
   <button className="button outline small" type="button" disabled={busy} onClick={()=>void control(playing?'pause':'play',bilibiliRoomSeconds(watch,Date.now()+clock.current))}>
    {playing?<Pause size={15}/>:<Play size={15}/>} {playing?t('房间暂停'):t('房间播放')}
   </button>
   <label>{t('跳到秒数')}<input type="number" min={0} max={bilibiliMaxSeconds} step={1} required value={position} onChange={event=>setPosition(event.target.value)}/></label>
   <button className="button outline small" type="submit" disabled={busy}>{t('同步跳转')}</button>
  </form>}
  <p>{t('B 站直接向每位成员提供画面。房间同步起播和跳转，播放器内的暂停和进度调整只影响自己。')}</p>
 </section>;
}
