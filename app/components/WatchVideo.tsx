'use client';
import {useEffect,useRef,useState,type RefObject,type VideoHTMLAttributes} from 'react';
import {WatchPlayerControls} from './WatchPlayerControls';
import {watchPreload} from '../../lib/watch-preload.mjs';
import {watchSync,bufferAhead} from '../../lib/watch-sync.mjs';
import {watchRecovery} from '../../lib/watch-recovery.mjs';
import {watchStartup} from '../../lib/watch-startup.mjs';
import {focusWatchSeek} from '../../lib/watch-seek.mjs';
import {watchLoadPolicy} from '../../lib/watch-network.mjs';
import {lowerWatchQuality,watchLevelQuality} from '../../lib/watch-quality.mjs';
import {defaultWatchLevel,watchIndexWarmer} from '../../lib/watch-playback.mjs';
import {watchErrorMessage} from '../../lib/watch-errors.mjs';
import {useResolutionNotice} from './ResolutionNotice';
import {Clapperboard,MonitorUp,RefreshCw} from 'lucide-react';
import {LoadingRing} from './LoadingRing';import {tr as t} from '../../lib/language.mjs';
type Props=Omit<VideoHTMLAttributes<HTMLVideoElement>,'src'|'ref'|'onError'> & {url:string,room?:string,group?:string,session?:string,sourceId?:string,videoRef:RefObject<HTMLVideoElement|null>,onFailure:(error?:string)=>void,sources?:{quality:string,url:string}[],onResolved?:(value:any)=>void,onQualityState?:(busy:boolean)=>void,watch:any,offset:number,owner:boolean,granted:boolean,onRequest:(kind:'play'|'pause'|'seek',seconds:number,onDeferred?:()=>void)=>Promise<boolean>,networkLatency?:number|null,getNetworkHealth?:()=>any,onBufferingState?:(value:boolean)=>void,onControlPending?:(value:boolean)=>void,audio:{value:number,locallyMuted:boolean,setVolume:(value:number)=>void,toggleMuted:()=>void},onBlocked:()=>void};
export function WatchVideo({url,room,group,session,sourceId,videoRef,onFailure,sources=[],onQualityState,onResolved,watch,offset,owner,granted,onRequest,audio,onBlocked,networkLatency,getNetworkHealth,onBufferingState,onControlPending,...props}:Props){
 const [loading,L]=useState(true),[error,E]=useState(''),[retry,R]=useState(0),[buffering,B]=useState(false),[levels,S]=useState<{index:number,height:number,quality:number}[]>([]),[singleQuality,SQ]=useState(0),[playingQuality,PQ]=useState(0),[selected,Q]=useState('original'),[sourceKey,K]=useState('original'),[qualityBusy,QB]=useState(false);const resolution=useResolutionNotice(),switching=useRef(false),warmer=useRef<ReturnType<typeof watchIndexWarmer>|null>(null),qualityCallback=useRef(onQualityState);qualityCallback.current=onQualityState;const mediaURL=sources.find(s=>s.quality===sourceKey)?.url||url;
 const [previewSource,PS]=useState<{url:string,kind:string}|null>(null),[cachedEnd,CE]=useState(0),[localPlaying,LP]=useState<boolean|null>(null),[requestPending,RP]=useState(false);
 const [suggestion,showSuggestion]=useState(0);
 const qualityAdvice=useRef({candidate:0,shown:false,dismissed:false});
 const [startupBuffering,SB]=useState(false),startup=useRef<ReturnType<typeof watchStartup>|null>(null),health=useRef(getNetworkHealth),bufferCallback=useRef(onBufferingState);health.current=getNetworkHealth;bufferCallback.current=onBufferingState;
 const policy=useRef<ReturnType<typeof watchLoadPolicy>|null>(null);
 const preloader=useRef<ReturnType<typeof watchPreload>|null>(null),previewBusy=useRef(false),network=useRef(networkLatency);network.current=networkLatency;
 const alive=useRef(true);const intent=useRef<{id:number,value:boolean,revision:any,accepted:boolean}|null>(null),commandID=useRef(0),commandQueue=useRef(Promise.resolve()),intentTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),pendingCallback=useRef(onControlPending);pendingCallback.current=onControlPending;
 const syncController=useRef<ReturnType<typeof watchSync>|null>(null);const syncProps=useRef({watch,offset,owner,onBlocked});syncProps.current={watch,offset,owner,onBlocked};
 useEffect(()=>{const v=videoRef.current;if(!v)return;const gate=watchStartup(v,{isPlaying:()=>intent.current?.value??syncProps.current.watch.playing,onState:value=>{SB(value);bufferCallback.current?.(value)}});startup.current=gate;const sync=watchSync(v,{canPlay:()=>gate.canPlay(),seekTo:value=>focusWatchSeek(v,value,{hls:engine.current,gate,preloader:preloader.current,warmer:warmer.current}),getWatch:()=>syncProps.current.watch,getOffset:()=>syncProps.current.offset,isOwner:()=>syncProps.current.owner,isSwitching:()=>switching.current||!!intent.current,onBlocked:()=>syncProps.current.onBlocked()});syncController.current=sync;return()=>{sync.close();gate.close();startup.current=null;syncController.current=null}},[videoRef]);
 useEffect(()=>{if(!watch.playing)startup.current?.suspend();syncController.current?.tick()},[watch,offset,owner]);
 function clearIntent(id:number){if(intent.current?.id!==id)return;clearTimeout(intentTimer.current);intent.current=null;LP(null);pendingCallback.current?.(false);syncController.current?.tick()}
 function reconcileIntent(){const current=intent.current,w=syncProps.current.watch;if(current?.accepted&&w.playing===current.value&&w.revision!==current.revision)clearIntent(current.id)}
 useEffect(reconcileIntent,[watch]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;clearTimeout(intentTimer.current);intent.current=null;pendingCallback.current?.(false)}},[]);
 async function request(kind:'play'|'pause'|'seek',seconds:number){
  if(kind==='seek')return onRequest(kind,seconds);
  const id=++commandID.current,authorized=owner||granted;RP(true);
  if(authorized){intent.current={id,value:kind==='play',revision:watch.revision,accepted:false};LP(kind==='play');pendingCallback.current?.(true);const v=videoRef.current;if(v){if(kind==='pause')v.pause();else{if(v.ended&&seconds===0)v.currentTime=0;if(startup.current?.canPlay()!==false)void v.play().catch(onBlocked)}}}
  try{const send=()=>alive.current&&syncProps.current.watch.session===watch.session&&syncProps.current.watch.url===watch.url?onRequest(kind,seconds,()=>clearIntent(id)):Promise.resolve(false);let response:Promise<boolean>;if(authorized){response=commandQueue.current.then(send);commandQueue.current=response.then(()=>{},()=>{})}else response=send();const accepted=await response;
   if(intent.current?.id===id){if(!accepted)clearIntent(id);else{intent.current.accepted=true;reconcileIntent();if(intent.current?.id===id)intentTimer.current=setTimeout(()=>clearIntent(id),1500)}}return accepted;
  }catch{clearIntent(id);return false}finally{if(alive.current&&commandID.current===id)RP(false)}
 }
 const resolvedCallback=useRef(onResolved);resolvedCallback.current=onResolved;
 const engine=useRef<any>(null),ready=useRef(false),callback=useRef(onFailure);callback.current=onFailure;
 useEffect(()=>{
  qualityAdvice.current={candidate:0,shown:false,dismissed:false};
  showSuggestion(0);
  const timer=setInterval(()=>{
   const advice=qualityAdvice.current,hls=engine.current,v=videoRef.current;
   if(!ready.current||!hls||!v||v.seeking||switching.current||!syncProps.current.watch.playing||advice.dismissed)return;
   const stats=hls.streamController?.fragCurrent?.stats;
   const first=stats?.loading?.first;
   const elapsed=first>0?performance.now()-first:0;
   const sample=elapsed>=2500&&!stats.loading.end&&stats.loaded>=65536?stats.loaded*8000/elapsed:0;
   const measured=(preloader.current?.status().networkBps||0)*8;
   const next=lowerWatchQuality(hls.levels,hls.loadLevel,sample||measured,bufferAhead(v));
   if(!next){advice.candidate=0;if(advice.shown){advice.shown=false;showSuggestion(0)}return}
   if(next===advice.candidate){advice.shown=true;showSuggestion(next)}
   advice.candidate=next;
  },1200);
  return()=>clearInterval(timer);
 },[session,mediaURL,retry,videoRef]);
 useEffect(()=>{let cancelled=false,ticket='',lease='',hls:any=null,failed=false;let recovery:ReturnType<typeof watchRecovery>|null=null;const requestID=crypto.randomUUID();const v=videoRef.current;policy.current=watchLoadPolicy({getHealth:()=>health.current?.()||{},getLatency:()=>network.current??null});L(true);E('');B(false);S([]);SQ(0);PQ(0);PS(null);CE(0);ready.current=false;
  const fail=(message?:string)=>{if(cancelled||failed)return;failed=true;ready.current=false;recovery?.close();L(false);E(watchErrorMessage(message));warmer.current?.close();preloader.current?.close();callback.current(message||'视频加载失败')};
  async function start(){try{const api=window.tongpin as any,result=api?.watchResolve?await api.watchResolve({url:mediaURL,requestID,room,group,session,sourceId:mediaURL===url?sourceId:undefined}):{url:mediaURL,local:mediaURL,kind:/\.m3u8(?:[?#]|$)/i.test(mediaURL)?'hls':'mp4'};ticket=result.ticket||'';lease=result.lease||'';if(cancelled){if(ticket)void api.watchRelease({ticket,lease}).catch(()=>{});return}if(!v)return;resolvedCallback.current?.(result);
    if(result.kind==='hls'){const {default:Hls}=await import('hls.js');if(cancelled)return;if(Hls.isSupported()){hls=new Hls({enableWorker:true,maxBufferLength:24,maxMaxBufferLength:30,maxBufferSize:64*1024*1024,backBufferLength:8,capLevelToPlayerSize:false,autoStartLoad:false,lowLatencyMode:false,xhrSetup:(xhr:XMLHttpRequest,asset:string)=>{const u=new URL(asset,location.href);if(u.origin===location.origin&&/^\/watch-media\//.test(u.pathname))xhr.setRequestHeader('X-Tongpin-Load-Mode',policy.current?.mode(v?bufferAhead(v):0)||'normal')}});engine.current=hls;recovery=watchRecovery(v,{getEngine:()=>hls,isPlaying:()=>intent.current?.value??syncProps.current.watch.playing,isBusy:()=>switching.current||!!intent.current,isBuffering:()=>startup.current?.holding()===true,onRecover:()=>{preloader.current?.interrupt();warmer.current?.interrupt()},onFailure:fail});const updateLevels=()=>{if(!cancelled)S(hls.levels.map((l:any,index:number)=>({index,height:l.height||0,quality:watchLevelQuality(l)})))};hls.on(Hls.Events.LEVELS_UPDATED,updateLevels);hls.on(Hls.Events.LEVEL_SWITCHED,(_e:any,data:any)=>{const level=hls.levels[data.level];if(level&&!cancelled)PQ(watchLevelQuality(level))});hls.on(Hls.Events.MANIFEST_PARSED,()=>{if(cancelled)return;updateLevels();const initial=defaultWatchLevel(hls.levels);hls.startLevel=initial.index;hls.loadLevel=initial.index;Q(initial.quality?String(initial.quality):'original');L(false);ready.current=true;hls.startLoad(-1);warmer.current=watchIndexWarmer(hls,v,{isBusy:()=>switching.current||previewBusy.current});preloader.current=watchPreload(hls,v,{local:result.local,policy:policy.current,getLatency:()=>network.current,isBusy:()=>switching.current||previewBusy.current,onState:(state:any)=>CE(state.end)});const low=[...hls.levels].filter((l:any)=>l.height>0).sort((a:any,b:any)=>a.height-b.height)[0];PS({url:low?.url?.[0]||result.local,kind:'hls'})});hls.on(Hls.Events.ERROR,(_e:any,data:any)=>{if(data.fatal)fail(data.type==='networkError'?'视频节点连接失败，请重试':'视频暂时无法解码，请尝试其他画质或屏幕共享')});hls.loadSource(result.local);hls.attachMedia(v)}else if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=result.local;L(false);ready.current=true}else fail()}
    else{v.src=result.local;PS({url:result.local,kind:result.kind});L(false);ready.current=true}
   }catch(e){fail((e as Error).message)}}
  void start();const metadata=()=>{if(!hls&&v)SQ(watchLevelQuality({height:v.videoHeight,width:v.videoWidth}))};v?.addEventListener('loadedmetadata',metadata);const mediaError=()=>fail();v?.addEventListener('error',mediaError);
  return()=>{cancelled=true;ready.current=false;recovery?.close();preloader.current?.close();preloader.current=null;previewBusy.current=false;policy.current=null;warmer.current?.close();warmer.current=null;v?.removeEventListener('error',mediaError);v?.removeEventListener('loadedmetadata',metadata);hls?.destroy();engine.current=null;if(v){v.pause();v.removeAttribute('src');v.load()}void(window.tongpin as any)?.watchRelease?.({ticket,lease,requestID}).catch(()=>{})}
 },[mediaURL,videoRef,room,session,sourceId,retry]);
 useEffect(()=>()=>{switching.current=false;qualityCallback.current?.(false)},[]);
 async function changeQuality(q:string){if(switching.current)return;qualityAdvice.current={candidate:0,shown:false,dismissed:false};showSuggestion(0);switching.current=true;void preloader.current?.reset();QB(true);qualityCallback.current?.(true);let cleanup=()=>{};try{await resolution.change(q,async()=>{const hls=engine.current;if(hls&&sourceKey==='original'&&(q==='original'||levels.some(l=>l.quality===Number(q)))){const target=q==='original'?defaultWatchLevel(hls.levels).index:levels.find(l=>l.quality===Number(q))!.index,v=videoRef.current;
     if(target>=0)await warmer.current?.prepare(target);Q(q);
     // Refresh a paused MSE frame only after the selected rendition is buffered.
     // This tiny local seek is suppressed from shared room playback events.
     if(v?.paused){const buffered=(_event:any,data:any)=>{if(target<0||data.frag?.level===target){hls.off('hlsFragBuffered',buffered);if(v.paused)v.currentTime=Math.min(v.currentTime+.001,Math.max(0,v.duration-.001))}};hls.on('hlsFragBuffered',buffered);cleanup=()=>hls.off('hlsFragBuffered',buffered)}
     if(v?.paused)hls.currentLevel=target;else hls.nextLevel=target}else if(q!==String(singleQuality)||!singleQuality){Q(q);K(q)}},()=>videoRef.current,levels.find(l=>l.quality===Number(q))?.height|| (singleQuality&&q===String(singleQuality)?videoRef.current?.videoHeight:undefined))}finally{cleanup();switching.current=false;QB(false);qualityCallback.current?.(false)}}
 return <><video {...props} preload="auto" ref={videoRef} controls={false} onWaiting={()=>B(true)} onPlaying={()=>B(false)} onCanPlay={()=>B(false)} onSeeking={()=>B(true)} onSeeked={()=>B((videoRef.current?.readyState||0)<3)} onPause={()=>B(false)} onEnded={()=>B(false)}/>{loading&&<div className="watch-loading" role="status"><LoadingRing size={30}/><strong>{t('正在解析并加载视频…')}</strong><small>{t('视频独立加载，通话保持连接')}</small></div>}{!loading&&!error&&(buffering||startupBuffering)&&(localPlaying??watch.playing)&&<span className="watch-buffering watch-buffer-spinner" role="status"><LoadingRing size={32}/>{t('正在缓冲视频…')}</span>}{!error&&<WatchPlayerControls video={videoRef} owner={owner} granted={granted} desiredPlaying={localPlaying??watch.playing} requestPending={requestPending} previewSource={previewSource} cachedEnd={cachedEnd} canPreview={()=>{const v=videoRef.current;return !!v&&!v.seeking&&!startup.current?.holding()&&!switching.current&&v.readyState>=3&&bufferAhead(v)>=6}} onPreviewBusy={value=>{previewBusy.current=value;if(value)preloader.current?.interrupt()}} loading={loading} buffering={buffering||startupBuffering} quality={selected} playingQuality={playingQuality||singleQuality} qualityBusy={qualityBusy} onQuality={q=>void changeQuality(q)} onRequest={request} volume={audio.value} muted={audio.locallyMuted} onVolume={audio.setVolume} onMute={audio.toggleMuted} qualities={[{value:'original',label:t(levels.length?'默认画质':'自动 / 原画'),available:true},...['360','480','720','1080','1440','2160'].map(q=>({value:q,label:q==='1440'?'2K · 1440p':q==='2160'?'4K · 2160p':q+'p',available:singleQuality===Number(q)||sources.some(s=>s.quality===q)||sourceKey==='original'&&levels.some(l=>l.quality===Number(q))}))]}/>}{suggestion>0&&!error&&<aside className="watch-quality-suggestion" aria-label={t('画质建议')}>
  <strong>{t('当前网络质量不佳')}</strong>
  <p>{t('是否将视频画质调整到 {0}？',suggestion+'p')}</p>
  <div><button className="button secondary small" onClick={()=>{qualityAdvice.current.dismissed=true;showSuggestion(0)}}>{t('取消')}</button><button className="button small" onClick={()=>void changeQuality(String(suggestion))}>{t('确定')}</button></div>
 </aside>}{resolution.content}{error&&<div className="video-error"><Clapperboard size={32}/><strong>{t(error)}</strong><p>{t('可以重试加载，语音聊天保持连接。')}</p><button className="button" onClick={()=>R(n=>n+1)}><RefreshCw size={17}/>{t('重新加载视频')}</button><button className="button" onClick={()=>callback.current()}><MonitorUp size={17}/>{t('打开屏幕共享')}</button></div>}</>
}
