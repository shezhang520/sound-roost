'use client';
import {useEffect,useRef,useState} from 'react';import {createPortal} from 'react-dom';import {Check} from 'lucide-react';import {LoadingRing} from './LoadingRing';
import {MUSIC_QUALITIES,MusicQualityNotice,musicSelectionState,savedMusicQuality} from '../../lib/music-quality.mjs';import {tr as t} from '../../lib/language.mjs';
type Playback='playing'|'paused'|'buffering'|'stopped'|'live';
export function MusicQuality({source,getEngine,onMessage,playback='live'}:{source:string,getEngine:()=>any,onMessage:(s:string)=>void,playback?:Playback}){
 const [value,S]=useState('hq'),[open,O]=useState(false),[pending,P]=useState(false),[actual,A]=useState<any>(null),[position,B]=useState({left:0,top:0,below:false});
 const root=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),run=useRef(0),current=useRef({getEngine,source,onMessage,playback});current.current={getEngine,source,onMessage,playback};
 const networkNotice=useRef(new MusicQualityNotice());
 useEffect(()=>{S(savedMusicQuality());return()=>{run.current++}},[]);
 useEffect(()=>{
  run.current++;P(false);A(null);networkNotice.current.badAt=null;
  const sample=()=>{const now=performance.now(),v=current.current.getEngine()?.musicListeningStatus?.(source);A(v&&now-v.at<6000?v:null);if(networkNotice.current.sample(savedMusicQuality(),v,now))current.current.onMessage(t('您的网络质量不佳，建议切换到标准品质'))};
  sample();const timer=setInterval(sample,1000);return()=>clearInterval(timer);
 },[source]);
 useEffect(()=>{
  if(!open)return;const close=()=>O(false),outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)&&!menu.current?.contains(e.target as Node))close()},key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close();button.current?.focus()}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);window.addEventListener('resize',close);window.addEventListener('scroll',close,true);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);window.removeEventListener('resize',close);window.removeEventListener('scroll',close,true)};
 },[open]);
 function show(){if(open){O(false);return}const r=button.current?.getBoundingClientRect();if(!r)return;const height=Math.min(350,innerHeight-24),below=r.top<=height+12;B({left:Math.max(12,Math.min(innerWidth-302,r.right-290)),top:Math.max(12,below?Math.min(innerHeight-height-12,r.bottom+8):r.top-height-8),below});O(true)}
 function deferred(state:Playback){return state==='paused'?t('音质偏好已保存，继续播放后应用。'):state==='buffering'?t('音质偏好已保存，缓冲完成后应用。'):t('音质偏好已保存，开始播放后应用。')}
 async function select(next:string){
  O(false);S(next);try{localStorage.setItem('tp_listen_quality',next)}catch{}
  const id=++run.current,{getEngine,source,onMessage}=current.current,engine=getEngine(),label=t(MUSIC_QUALITIES[next as keyof typeof MUSIC_QUALITIES].label);
  if(!engine?.setListeningQuality){onMessage(t('音质偏好已保存，连接恢复后应用。'));return}
  engine.setListeningQuality(next);
  if(!source||source===engine.id){onMessage(t('音质偏好已保存，下次接收音乐时生效。'));return}
  if(['paused','buffering','stopped'].includes(current.current.playback)){onMessage(deferred(current.current.playback));return}
  if(engine.listenSupported===false&&!engine.direct?.isReady(source)){onMessage(t('音质偏好已保存；此频道主机尚不支持音质切换，请升级主机。'));return}
  P(true);onMessage(t('正在切换音质…'));const started=performance.now();
  try{
   for(let i=0;i<50;i++){
    await new Promise(r=>setTimeout(r,200));if(run.current!==id||current.current.source!==source)return;
    if(getEngine()!==engine){onMessage(t('音质偏好已保存，连接恢复后应用。'));return}
    if(['paused','buffering','stopped'].includes(current.current.playback)){onMessage(deferred(current.current.playback));return}
    const status=engine.musicListeningStatus(source);
    if(musicSelectionState(next,status,started)==='applied'){A(status);onMessage(t('音质切换成功：{0} · {1} kbps',label,Math.round(status.bitrate/1000)));return}
   }
   if(run.current!==id)return;
   const status=engine.musicListeningStatus(source);
   if(status&&performance.now()-status.at<6000){A(status);onMessage(t('已选择 {0}；当前编码 {1} kbps，尚未达到所选音质。',label,Math.round(status.bitrate/1000)))}
   else if(engine.listenSupported===false&&!engine.direct?.isReady(source))onMessage(t('音质偏好已保存；此频道主机尚不支持音质切换，请升级主机。'));
   else onMessage(t('音质偏好已保存，暂未收到音乐数据；恢复播放后会应用。'));
  }finally{if(run.current===id)P(false)}
 }
 return <div className="music-quality" ref={root}>
  <button ref={button} className={'music-quality-trigger'+(open?' active':'')} disabled={pending} aria-label={t('一起听音质')} aria-haspopup="menu" aria-expanded={open} title={actual?t('所选音质：{0} · 当前编码 {1} kbps',t(MUSIC_QUALITIES[value as keyof typeof MUSIC_QUALITIES].label),Math.round(actual.bitrate/1000)):t('仅调整我听到的音质')} onClick={show}>{pending?<LoadingRing size={15}/>:t(MUSIC_QUALITIES[value as keyof typeof MUSIC_QUALITIES].badge)}</button>
  {open&&createPortal(<div className="playback-mode-menu music-quality-menu" data-placement={position.below?'below':'above'} ref={menu} role="menu" aria-label={t('一起听音质')} style={{left:position.left,top:position.top}}>
   <header><strong>{t('一起听音质')}</strong><small>{t('仅影响自己，自动记住')}</small></header>
   {(['sq','hq','standard','eco'] as const).map(id=><button key={id} role="menuitemradio" aria-checked={id===value} onClick={()=>void select(id)}><span><strong>{t(MUSIC_QUALITIES[id].label)}</strong><small>{t('目标 {0} kbps · 48 kHz 立体声',MUSIC_QUALITIES[id].bitrate/1000)}</small></span>{id===value&&<Check size={16}/>}</button>)}
   <footer>{actual?<b>{t('当前编码：{0} kbps',Math.round(actual.bitrate/1000))}</b>:<b>{t('等待音乐数据')}</b>}<small>{t('优先使用所选音质，网络不佳会提醒。SQ 为高码率 Opus，并非无损；效果取决于音源。')}</small></footer>
  </div>,document.body)}
 </div>;
}

