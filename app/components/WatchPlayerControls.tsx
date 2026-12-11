'use client';
import {useEffect,useRef,useState,type RefObject,type CSSProperties} from 'react';
import {Play,Pause,Volume2,VolumeX,Expand,Minimize,ShieldCheck} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {WatchSeekPreview} from './WatchSeekPreview';
import {PlayerQualityMenu} from './PlayerQualityMenu';
import {tr as t} from '../../lib/language.mjs';
const stamp=(value:number)=>{const n=Math.max(0,Math.floor(value||0));return(n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n/60)%60).padStart(n>=3600?2:1,'0')+':'+String(n%60).padStart(2,'0');};
type Props={standalone?:boolean,requestPending?:boolean,previewSource:{url:string,kind:string}|null,cachedEnd:number,canPreview:()=>boolean,onPreviewBusy:(value:boolean)=>void,video:RefObject<HTMLVideoElement|null>,owner:boolean,granted:boolean,desiredPlaying:boolean,loading:boolean,buffering:boolean,quality:string,playingQuality?:number,qualityBusy:boolean,qualities:{value:string,label:string,available:boolean}[],onQuality:(value:string)=>void,onRequest:(kind:'play'|'pause'|'seek',seconds:number)=>Promise<boolean>,volume:number,muted:boolean,onVolume:(value:number)=>void,onMute:()=>void};
export function WatchPlayerControls(p:Props){
 const root=useRef<HTMLDivElement>(null),dragRef=useRef<number|null>(null),[drag,D]=useState<number|null>(null),[state,S]=useState({time:0,duration:0,buffer:0}),[full,F]=useState(false),[menu,M]=useState(false),[idle,I]=useState(false),[fullError,E]=useState(''),[hoverTime,H]=useState<number|null>(null);
 const pendingRef=useRef<{time:number,id:number,expires:number}|null>(null),sequence=useRef(0),[pending,P]=useState<number|null>(null);
 const wakeControls=useRef<()=>void>(()=>{});
 useEffect(()=>{const v=p.video.current;if(!v)return;const update=()=>{let buffer=0;for(let i=0;i<v.buffered.length;i++)if(v.buffered.start(i)<=v.currentTime+.1&&v.buffered.end(i)>v.currentTime)buffer=v.buffered.end(i);const seek=pendingRef.current;if(seek&&(Math.abs(v.currentTime-seek.time)<.6||Date.now()>seek.expires)){pendingRef.current=null;P(null)}const next={time:v.currentTime||0,duration:Number.isFinite(v.duration)?v.duration:0,buffer};S(old=>old.time===next.time&&old.duration===next.duration&&old.buffer===next.buffer?old:next);};const events=['timeupdate','seeking','seeked','durationchange','loadedmetadata','progress','emptied'];for(const event of events)v.addEventListener(event,update);update();const timer=setInterval(update,100);return()=>{clearInterval(timer);for(const event of events)v.removeEventListener(event,update)}},[p.video]);
 useEffect(()=>{const changed=()=>F(document.fullscreenElement===root.current?.closest('.media-frame'));document.addEventListener('fullscreenchange',changed);changed();return()=>document.removeEventListener('fullscreenchange',changed)},[]);
 useEffect(()=>{
  const frame=root.current?.closest('.media-frame');
  if(!frame)return;
  let timer:ReturnType<typeof setTimeout>;
  const held=()=>p.loading||menu||dragRef.current!==null;
  const wake=()=>{
   I(false);
   clearTimeout(timer);
   if(!held())timer=setTimeout(()=>{if(!held())I(true)},5000);
  };
  const events=['pointermove','pointerdown','focusin','keydown'];
  for(const event of events)frame.addEventListener(event,wake);
  document.addEventListener('fullscreenchange',wake);
  wakeControls.current=wake;
  wake();
  return()=>{
   clearTimeout(timer);
   for(const event of events)frame.removeEventListener(event,wake);
   document.removeEventListener('fullscreenchange',wake);
   wakeControls.current=()=>{};
  };
 },[p.loading,menu,drag!==null]);
 // Keep the released thumb at the requested position until the accepted seek
 // reaches the media element. Unapproved guests continue to see actual playback.
 const seek=(time:number)=>{
  const id=++sequence.current;
  if(p.owner||p.granted){pendingRef.current={time,id,expires:Date.now()+10000};P(time)}
  const clear=()=>{if(pendingRef.current?.id===id){pendingRef.current=null;P(null)}};
  void p.onRequest('seek',time).then(accepted=>{if(!accepted)clear()}).catch(clear);
 };
 const preview=(n:number)=>{dragRef.current=n;D(n);},commit=()=>{const n=dragRef.current;dragRef.current=null;D(null);H(null);if(n!==null)seek(n)};
 const togglePlayback=()=>{
  const v=p.video.current;
  if(v)void p.onRequest(p.desiredPlaying?'pause':'play',!p.desiredPlaying&&v.ended?0:v.currentTime);
 };
 const shortcut=useRef<(event:KeyboardEvent)=>void>(()=>{});
 shortcut.current=event=>{
  const {key}=event;
  if(key!==' '&&key!=='ArrowLeft'&&key!=='ArrowRight')return;
  if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||p.loading||menu||dragRef.current!==null)return;
  const frame=root.current?.closest('.media-frame'),target=event.target;
  const modal=document.querySelector('[aria-modal="true"]');
  if(!frame?.getClientRects().length||!(target instanceof HTMLElement)||(modal&&(!p.standalone||!modal.contains(frame))))return;
  if(target!==document.body&&target!==document.documentElement&&!frame.contains(target))return;
  if(target.isContentEditable||target.closest('textarea, select, [role="menu"], [role="textbox"]'))return;
  const button=target.closest('button');
  if(button&&!button.matches('.watch-play-toggle')&&
    !(document.fullscreenElement===frame&&button.matches('.watch-fullscreen-toggle')))return;
  if(target.matches('input')&&!target.closest('.watch-player-seek'))return;
  const v=p.video.current;
  if(!v)return;
  event.preventDefault();
  if(event.repeat)return;
  wakeControls.current();
  if(key===' '){togglePlayback();return}
  if(!Number.isFinite(v.duration)||v.duration<=0)return;
  const position=pendingRef.current?.time??v.currentTime;
  const time=Math.min(Math.max(0,v.duration-.01),Math.max(0,position+(key==='ArrowLeft'?-10:10)));
  if(Math.abs(time-position)>.005)seek(time);
 };
 useEffect(()=>{
  const handle=(event:KeyboardEvent)=>shortcut.current(event);
  document.addEventListener('keydown',handle);
  return()=>document.removeEventListener('keydown',handle);
 },[]);
 const position=drag??pending??state.time,previewTime=drag??hoverTime;
 async function fullscreen(button:HTMLButtonElement){
  const frame=root.current?.closest<HTMLElement>('.media-frame');
  if(!frame)return;
  E('');
  try{
   if(document.fullscreenElement===frame)await document.exitFullscreen();
   else await frame.requestFullscreen();
   // Release only the clicked toggle; document shortcuts also work without focus.
   if(document.activeElement===button)button.blur();
  }catch{E(t('无法进入全屏，请重试'))}
 }
 const seekLabel=p.owner?'调整播放进度':'申请调整播放进度',playLabel=p.owner?(p.desiredPlaying?'暂停播放':'继续播放'):(p.desiredPlaying?'申请暂停播放':'申请继续播放');
 const qualityLabel=p.quality==='original'&&p.playingQuality?p.playingQuality+'p':p.qualities.find(q=>q.value===p.quality)?.label||p.quality;
 return <div ref={root} className={'watch-player-controls'+(idle&&!menu&&drag===null?' idle':'')} tabIndex={-1} aria-label={t(p.standalone?'附件视频播放器控制':'一起看播放器控制')} aria-keyshortcuts="Space ArrowLeft ArrowRight">
  <div className="watch-player-seek" style={{'--played':((position)/(state.duration||1)*100)+'%','--buffered':(state.buffer/(state.duration||1)*100)+'%','--cached':(Math.min(state.duration,p.cachedEnd)/(state.duration||1)*100)+'%'} as CSSProperties}><div className="watch-player-track"><em/><i/><b/></div><input type="range" min="0" max={state.duration||1} step=".1" disabled={p.loading||!state.duration} aria-label={t(seekLabel)} aria-valuetext={stamp(position)} value={position} onPointerMove={e=>{const box=e.currentTarget.getBoundingClientRect();H(Math.max(0,Math.min(state.duration,(e.clientX-box.left)/box.width*state.duration)))}} onPointerLeave={()=>H(null)} onChange={e=>preview(Number(e.target.value))} onPointerUp={commit} onKeyUp={e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key))commit()}} onPointerCancel={()=>{dragRef.current=null;D(null)}} onBlur={()=>{dragRef.current=null;D(null)}}/><WatchSeekPreview blocked={p.loading||p.buffering||p.qualityBusy||pending!==null} source={p.previewSource} time={previewTime} position={(previewTime??0)/(state.duration||1)*100} label={stamp(previewTime??0)} canLoad={p.canPreview} onBusy={p.onPreviewBusy}/></div>
  <div className="watch-player-row">
   <button className="watch-play-toggle" aria-busy={p.requestPending||undefined} aria-label={t(playLabel)} title={t(playLabel)+' · Space'} disabled={p.loading} onClick={togglePlayback}>
    {(p.buffering&&p.desiredPlaying||p.requestPending&&!p.owner&&!p.granted)?<LoadingRing size={21}/>:p.desiredPlaying?<Pause size={21}/>:<Play size={21}/>}
   </button>
   <time>{stamp(position)}<span> / {stamp(state.duration)}</span></time><span className="watch-player-spacer"/>
   {!p.owner&&<span className="watch-player-authority" title={t(p.granted?'已获本次播放控制权':'申请操作不会中断当前播放')}><ShieldCheck size={14}/><span>{t(p.granted?'已获本次播放控制权':'发起人控制中 · 操作需申请')}</span></span>}
   <div className="watch-player-volume">
    <button aria-label={t(p.muted?'取消视频静音':'视频静音')} onClick={p.onMute}>{p.muted||!p.volume?<VolumeX size={19}/>:<Volume2 size={19}/>}</button>
    <input type="range" min="0" max="100" step="1" value={p.volume*100} aria-label={t('观看音量')} onChange={e=>p.onVolume(Number(e.target.value)/100)}/>
   </div>
   {p.qualities.length>0&&<PlayerQualityMenu label={t('一起看画质')} open={menu} onOpen={M} busy={p.qualityBusy} disabled={p.loading||p.qualityBusy}
    selected={p.quality} display={p.qualityBusy?t('正在切换…'):qualityLabel} options={p.qualities} onQuality={p.onQuality}/>}
   <button className="watch-fullscreen-toggle" aria-label={t(full?'退出全屏':'全屏观看')} title={t(full?'退出全屏 · Esc':'全屏观看')} onClick={e=>void fullscreen(e.currentTarget)}>{full?<Minimize size={20}/>:<Expand size={20}/>}</button>
  </div>
  {fullError&&<small role="status">{fullError}</small>}
 </div>;
}
