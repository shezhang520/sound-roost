'use client';

import {useEffect,useRef,useState} from 'react';
import Hls from 'hls.js';
import {ChevronLeft,ChevronRight,Copy,Download,ExternalLink,Forward,ScanText} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {tr as t} from '../../lib/language.mjs';
import {attachmentPreviewURL,isVideoAttachment,type ViewerFile} from '../../lib/attachment-preview';
import {DownloadAttachment} from './AttachmentDownload';
import {AttachmentImage,MediaTool,type ImageActions} from './AttachmentImage';
import {openContextMenu,type MenuItem} from './ContextMenu';
import {WatchPlayerControls} from './WatchPlayerControls';

type HostAction=(action:string,fields?:Record<string,string>)=>void;
type Destination={id:string,name:string,mode?:'local'|'source'};
type Group={id:string,name:string,customName?:boolean};
type Destinations={friends:Destination[],rooms:Destination[]};
const download=(file:ViewerFile)=>{const a=document.createElement('a');a.href=file.url;a.download=file.name;a.click()};

async function viewerRequest<T>(file:ViewerFile,action:string,data:object,signal:AbortSignal):Promise<T>{
 const response=await fetch(file.actions+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});
 const result=await response.json() as T&{error?:string};
 if(!response.ok)throw Error(result.error||'操作失败');
 return result;
}

function AttachmentForward({file,onClose,onSent}:{file:ViewerFile,onClose:()=>void,onSent:()=>void}){
 const [list,setList]=useState<Destinations|null>(null),[tab,setTab]=useState<'channel'|'friend'>('channel'),[query,setQuery]=useState('');
 const [destination,selectDestination]=useState<Destination|null>(null),[groups,setGroups]=useState<Group[]|null>(null),[group,setGroup]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const transfer=useRef<AbortController|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void viewerRequest<Destinations>(file,'destinations',{},controller.signal).then(value=>{
   setList(value);if(!value.rooms.length&&value.friends.length)setTab('friend');
  }).catch(error=>{if(!controller.signal.aborted)setError(error.message)});
  return()=>{controller.abort();transfer.current?.abort()};
 },[file]);
 useEffect(()=>{
  if(tab!=='channel'||!destination)return;
  const controller=new AbortController();
  void viewerRequest<{groups:Group[]}>(file,'destinations',{room:destination.id,mode:destination.mode},controller.signal).then(value=>{
   setGroups(value.groups);setGroup(value.groups[0]?.id||'');
  }).catch(error=>{if(!controller.signal.aborted)setError(error.message)});
  return()=>controller.abort();
 },[file,destination,tab]);
 function changeTab(value:'friend'|'channel'){
  setTab(value);selectDestination(null);setGroups(null);setGroup('');setError('');
 }
 async function send(){
  if(!destination||busy||tab==='channel'&&groups===null)return;
  const controller=new AbortController();transfer.current=controller;
  setBusy(true);setError('');
  try{
   await viewerRequest(file,'forward',tab==='friend'?{kind:tab,peer:destination.id}:{kind:tab,room:destination.id,mode:destination.mode,group},controller.signal);
   onSent();
  }catch(error){
   if(!controller.signal.aborted)setError((error as Error).message);
  }finally{transfer.current=null;setBusy(false)}
 }
 const options=(list?.[tab==='channel'?'rooms':'friends']||[]).filter(value=>value.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 return <div className="attachment-forward-layer" onPointerDown={event=>{if(event.target===event.currentTarget&&!busy)onClose()}}>
  <section className="attachment-forward" role="dialog" aria-modal="true" aria-label={t('转发附件')} onKeyDown={event=>{if(event.key==='Escape'&&!busy){event.preventDefault();event.stopPropagation();onClose()}}}>
   <header><Forward size={20}/><div><h2>{t('转发附件')}</h2><p title={file.name}>{file.name}</p></div></header>
   <div className="attachment-forward-tabs">
    <button type="button" aria-pressed={tab==='channel'} disabled={busy} onClick={()=>changeTab('channel')}>{t('频道')}</button>
    <button type="button" aria-pressed={tab==='friend'} disabled={busy} onClick={()=>changeTab('friend')}>{t('好友')}</button>
   </div>
   <input autoFocus disabled={busy} aria-label={t('搜索转发目标')} placeholder={t('搜索转发目标')} value={query} onChange={event=>setQuery(event.target.value)}/>
   <div className="attachment-recipient-list" aria-label={t('转发目标')}>
    {!list&&!error?<p className="attachment-progress"><LoadingRing size={17}/>{t('正在读取…')}</p>:
     list&&!options.length?<p>{t(tab==='friend'?'没有可转发的好友。':'没有可转发的频道。')}</p>:
     options.map(option=><button type="button" key={(option.mode||'')+option.id} disabled={busy} aria-pressed={destination===option} onClick={()=>{
      selectDestination(option);setGroups(null);setGroup('');setError('');
     }}><span>{tab==='channel'?'#':option.name.trim()[0]?.toUpperCase()}</span><strong>{option.name}</strong>
     {option.mode&&<small>{t(option.mode==='local'?'本机频道':'当前服务器')}</small>}</button>)}
   </div>
   {tab==='channel'&&destination&&groups===null&&!error&&<p className="attachment-progress"><LoadingRing size={16}/>{t('正在读取…')}</p>}
   {tab==='channel'&&!!groups?.length&&<label>{t('房间')}<select value={group} onChange={event=>setGroup(event.target.value)} disabled={busy}>
    {groups.map(value=><option key={value.id} value={value.id}>{value.customName?value.name:t(value.name)}</option>)}
   </select></label>}
   {error&&<p className="attachment-forward-error" role="alert">{t(error)}</p>}
   <footer>
    <button className="button small outline" onClick={onClose} disabled={busy}>{t('取消')}</button>
    <button className="button small" onClick={()=>void send()} disabled={busy||!destination||tab==='channel'&&groups===null}>
     {busy?<><LoadingRing size={16}/>{t('正在转发附件…')}</>:t('转发')}
    </button>
   </footer>
  </section>
 </div>;
}

function AttachmentVideo({file}:{file:ViewerFile}){
 const video=useRef<HTMLVideoElement>(null),[playing,P]=useState(false),[loading,L]=useState(true),[buffer,B]=useState(false),[error,E]=useState(''),[retry,R]=useState(0);
 const [volume,V]=useState(.65),[muted,M]=useState(false);
 const refused=()=>false,noop=()=>{};
 useEffect(()=>{
  const element=video.current;
  if(!element)return;
  let mux:Hls|undefined,disposed=false;
  const url=attachmentPreviewURL(file,'video');
  L(true);P(false);B(false);E('');
  const fail=()=>{if(!disposed){E('现在无法播放预览，可重试或下载原文件。');L(false);B(false)}};
  const timeout=setTimeout(fail,url.includes('/preview/index.m3u8')?210000:25000);
  const ready=()=>{clearTimeout(timeout);L(false);E('')};
  const waiting=()=>B(true),play=()=>{P(true);B(false)},pause=()=>{P(false);B(false)};
  const events={loadedmetadata:ready,canplay:()=>B(false),playing:play,pause,ended:pause,waiting,stalled:waiting,error:fail};
  for(const [name,handler] of Object.entries(events))element.addEventListener(name,handler);
  if(url.includes('/preview/index.m3u8')&&Hls.isSupported()){
   mux=new Hls({maxBufferLength:12,maxMaxBufferLength:20,backBufferLength:8,maxBufferSize:5*1024*1024,capLevelToPlayerSize:true,enableWorker:true,
    manifestLoadPolicy:{default:{maxTimeToFirstByteMs:200000,maxLoadTimeMs:200000,timeoutRetry:null,errorRetry:null}}});
   mux.on(Hls.Events.ERROR,(_event,data)=>{if(data.fatal)fail()});
   mux.loadSource(url);mux.attachMedia(element);
  }else if(url)element.src=url;
  else fail();
  return()=>{disposed=true;clearTimeout(timeout);for(const [name,handler] of Object.entries(events))element.removeEventListener(name,handler);mux?.destroy();element.removeAttribute('src');element.load()};
 },[file.url,retry]);
 useEffect(()=>{if(video.current){video.current.volume=volume;video.current.muted=muted}},[volume,muted]);
 return <>
  <div className="media-frame attachment-video-frame">
   <video ref={video} playsInline preload="metadata" aria-label={t('附件视频预览')}/>
   {(loading||error)&&<div className="attachment-viewer-state" role="status">{loading?<><LoadingRing size={23}/>{t('正在准备视频预览…')}</>:<><span>{t(error)}</span><button className="button small outline" onClick={()=>R(n=>n+1)}>{t('重新加载')}</button></>}</div>}
   <WatchPlayerControls standalone video={video} owner granted desiredPlaying={playing} loading={loading||!!error} buffering={buffer} cachedEnd={0}
    previewSource={null} canPreview={refused} onPreviewBusy={noop} quality="480" qualityBusy={false} qualities={[]} onQuality={noop}
    onRequest={async(kind,time)=>{const player=video.current;if(!player)return false;try{if(kind==='seek')player.currentTime=time;else if(kind==='pause')player.pause();else{if(player.ended)player.currentTime=0;await player.play()}return true}catch{return false}}}
    volume={volume} onVolume={V} muted={muted} onMute={()=>M(old=>!old)}/>
  </div>
  <div className="attachment-viewer-footer"><span>{t('预览画质最高 480p')}</span><DownloadAttachment file={file} className="button small"><Download size={16}/>{t('下载原文件')}</DownloadAttachment></div>
 </>;
}

export function AttachmentViewer({file,gallery=[],host,nativeBusy=false,pinned=false,notification='',onNotice}:{
 file:ViewerFile,gallery?:ViewerFile[],host?:HostAction,nativeBusy?:boolean,pinned?:boolean,notification?:string,onNotice?:(text:string)=>void,
}){
 const [selected,setSelected]=useState(file.id),[forward,setForward]=useState(false),[localNote,setLocalNote]=useState('');
 const image=useRef<ImageActions|null>(null);
 useEffect(()=>{setSelected(file.id);setForward(false);setLocalNote('')},[file.id]);
 const items=gallery.filter(row=>row.available&&(row.image||isVideoAttachment(row)));
 const active=items.find(row=>row.id===selected)||file,video=isVideoAttachment(active),index=items.findIndex(row=>row.id===active.id);
 const notify=onNotice||setLocalNote;
 function select(delta:number){
  const next=items[index+delta];if(!next)return;
  setSelected(next.id);setForward(false);
  host?.('selected',{id:next.id});
 }
 function context(event:React.MouseEvent<HTMLDivElement>){
  const target=event.target as Element;
  if(target.closest('input, textarea, select, .attachment-forward-layer')||!active.available)return;
  const list:MenuItem[]=[];
  if(host)list.push({label:t(video?'使用系统播放器打开':'使用系统图片查看器打开'),icon:<ExternalLink size={16}/>,disabled:nativeBusy,
   action:()=>host('system',{id:active.id})});
  if(!video||host)list.push({label:t('复制'),icon:<Copy size={16}/>,separator:!!host,disabled:video?nativeBusy:!image.current,
   action:()=>video?host?.('copy-file',{id:active.id}):image.current?.copy()});
  if(active.actions)list.push({label:t('转发'),icon:<Forward size={16}/>,action:()=>{
   if(document.fullscreenElement)void document.exitFullscreen().then(()=>setForward(true)).catch(()=>setForward(true));
   else setForward(true);
  }});
  if(!video)list.push({label:t('提取文字'),icon:<ScanText size={16}/>,disabled:!image.current,action:()=>image.current?.ocr()});
  list.push({label:t('另存为'),icon:<Download size={16}/>,separator:true,action:()=>download(active)});
  openContextMenu(event,list);
 }
 if(video&&active.senderSource&&!active.archived)return <div className="attachment-viewer">
  <h2 id="modal-title">{active.name}</h2><p>{t('视频原件保存在发送者电脑。下载到本机后即可播放。')}</p>
  <DownloadAttachment file={file} className="button small"><Download size={16}/>{t('下载原文件')}</DownloadAttachment>
 </div>;
 return <div className={'attachment-viewer'+(host?' native-viewer':'')} aria-label={t(video?'声栖视频预览':'声栖图片预览')} onContextMenu={context}>
  <header><span>{t(video?'声栖视频预览':'声栖图片预览')}</span><h2 id="modal-title" title={active.name}>{active.name}</h2>
   {items.length>1&&index>=0&&<div className="attachment-gallery">
    <MediaTool label="上一个附件" icon={<ChevronLeft size={18}/>} action={()=>select(-1)} disabled={index===0}/>
    <span>{index+1} / {items.length}</span>
    <MediaTool label="下一个附件" icon={<ChevronRight size={18}/>} action={()=>select(1)} disabled={index===items.length-1}/>
   </div>}
  </header>
  {!active.available?<p role="status">{t('这个附件已不可用。')}</p>:video?<AttachmentVideo key={active.url} file={active}/>:
   <AttachmentImage key={active.url} file={active} actions={image} native={!!host} pinned={pinned} onPin={()=>host?.('pin')}
    onSaveEdit={url=>host?.('save-edit',{url,id:active.id})} onNotice={notify}/>}
  {forward&&<AttachmentForward file={active} onClose={()=>setForward(false)} onSent={()=>{setForward(false);notify('附件已转发。')}}/>}
  {(nativeBusy||notification||localNote)&&<div className="attachment-feedback" role="status">
   {nativeBusy?<><LoadingRing size={16}/>{t('正在准备文件…')}</>:t(notification||localNote)}
  </div>}
 </div>;
}

