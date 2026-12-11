'use client';

import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Camera,Expand,Minimize,Monitor,Users,Volume2} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {defaultLiveQuality,liveOptions} from '../../lib/media-quality.mjs';
import {openContextMenu} from './ContextMenu';
import {PlayerQualityMenu} from './PlayerQualityMenu';
import {useResolutionNotice} from './ResolutionNotice';
import {MicrophoneIcon} from './VoiceActivity';

const cameraDoubleClickDelay = 500;

function toggleCameraFullscreen(frame:Element){
 void (document.fullscreenElement===frame?document.exitFullscreen():frame.requestFullscreen()).catch(()=>{});
}

export type MediaTile={
 key:string;
 peer:string;
 name:string;
 kind:'camera'|'screen';
 stream:MediaStream;
 quality?:string;
 latency?:number|null;
 local?:boolean;
};

export type MediaMember={peer:string;name:string;avatar?:string;local?:boolean;mic?:boolean};

type Props={
 items:MediaTile[];
 members?:MediaMember[];
 onQuality:(item:MediaTile,value:string)=>Promise<void>|void;
 onMember:(id:string)=>void;
 getShareVolume:(id:string)=>number;
 onShareVolume:(id:string,value:number)=>void;
 compact?:boolean;
};

type ContentProps={
 tile:MediaTile;
 quality:string;
 onQuality:(value:string)=>Promise<void>|void;
 fullscreen:()=>Promise<void>|undefined;
 full:boolean;
 onMember:()=>Promise<void>|void;
 actions:ReactNode;
 roster:ReactNode;
};

function MediaWallContent({tile,quality,onQuality,fullscreen,full,onMember,actions,roster}:ContentProps){
 const video=useRef<HTMLVideoElement>(null),[open,setOpen]=useState(false);
 const [size,setSize]=useState<{width:number;height:number}|null>(null);
 const resolution=useResolutionNotice();
 const screen=tile.kind==='screen';
 const kind=t(screen?'屏幕共享':'摄像头'),title=tile.name+' · '+kind;
 const options=liveOptions(tile.kind).map(value=>({value,label:value+'p'}));
 useEffect(()=>{
  const element=video.current;
  if(!element)return;
  const measure=()=>{
   const width=element.videoWidth,height=element.videoHeight;
   if(width>2&&height>2)setSize(previous=>previous?.width===width&&previous.height===height?previous:{width,height});
  };
  setSize(null);
  element.srcObject=tile.stream;
  element.addEventListener('resize',measure);
  element.addEventListener('loadedmetadata',measure);
  measure();
  void element.play().catch(()=>{});
  return()=>{
   element.removeEventListener('resize',measure);
   element.removeEventListener('loadedmetadata',measure);
   element.srcObject=null;
  };
 },[tile.stream]);
 return <>
  <div className="media-wall-bar">
   <button type="button" className="media-wall-source" title={title} aria-label={t('调整成员音量 ')+title} onClick={()=>{void onMember()}}>
    <span className="media-wall-source-icon">{screen?<Monitor size={16}/>:<Camera size={16}/>}</span>
    <span className="media-wall-source-text">
     <strong>{tile.name}{tile.local?t(' · 你'):''}</strong>
     <small>{kind}{tile.latency!=null?' · '+tile.latency+' ms':''}</small>
    </span>
   </button>
   <div className="media-wall-actions" aria-label={t('实时画面控制')}>
    {(!tile.local||screen)&&<PlayerQualityMenu label={t(tile.local?'共享画质':screen?'共享画面分辨率':'摄像头画质')}
     note={tile.local?t('设置此屏幕的共享画质'):undefined} open={open} onOpen={setOpen} busy={resolution.waiting}
     selected={quality} display={size?size.height+'p':t('画质')} options={options}
     onQuality={value=>{void resolution.change(value,()=>onQuality(value),()=>video.current,undefined,6)}}/>}
    {actions}
    <button type="button" aria-label={t(full?'退出画面墙全屏':'画面墙全屏')} title={t(full?'退出全屏':'全屏观看 · Esc 退出')}
     onClick={()=>{void fullscreen()?.catch(()=>{})}}>{full?<Minimize size={17}/>:<Expand size={17}/>}</button>
   </div>
  </div>
  <div className={'media-wall-stage'+(roster?'':' roster-hidden')}>
   <div className="media-wall-tile" onContextMenu={event=>openContextMenu(event,[
    {label:t(full?'退出画面墙全屏':'全屏观看'),action:fullscreen},
    {label:t('调节成员音量'),action:onMember},
   ],tile.name)}>
    <video className={tile.local&&!screen?'media-mirrored':undefined} ref={video} muted autoPlay playsInline aria-label={title}/>
    {resolution.content}
   </div>
   {roster}
  </div>
 </>;
}

function MemberCamera({tile,cancelMemberClick}:{tile:MediaTile;cancelMemberClick:()=>void}){
 const frame=useRef<HTMLDivElement>(null),video=useRef<HTMLVideoElement>(null);
 const [full,setFull]=useState(false);
 useEffect(()=>{
  const root=frame.current,element=video.current;
  if(!root||!element)return;
  const onFullscreen=()=>setFull(document.fullscreenElement===root);
  root.addEventListener('fullscreenchange',onFullscreen);
  element.srcObject=tile.stream;
  void element.play().catch(()=>{});
  return()=>{
   root.removeEventListener('fullscreenchange',onFullscreen);
   element.srcObject=null;
  };
 },[tile.stream]);
 const label=full?t('退出摄像头全屏'):t('全屏观看')+' · '+tile.name+' · '+t('摄像头');
 return <div className="media-roster-camera" ref={frame}>
  <video className={tile.local?'media-mirrored':undefined} ref={video} muted autoPlay playsInline aria-hidden="true"
   title={full?t('双击退出全屏'):t('双击全屏观看摄像头')}/>
  <button type="button" className="media-roster-camera-fullscreen" aria-label={label} title={label} onClick={()=>{
   cancelMemberClick();
   if(frame.current)toggleCameraFullscreen(frame.current);
  }}>
   {full?<Minimize size={15}/>:<Expand size={13}/>}
  </button>
 </div>;
}

export function MediaWall({items,members,onQuality,onMember,getShareVolume,onShareVolume,compact=false}:Props){
 const root=useRef<HTMLDivElement>(null);
 const memberClick=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const [focus,setFocus]=useState(''),[full,setFull]=useState(false);
 const [rosterVisible,setRosterVisible]=useState(true);
 const [qualities,setQualities]=useState<Record<string,string>>({});
 useEffect(()=>{
  const changed=()=>setFull(document.fullscreenElement===root.current);
  const exit=(event:KeyboardEvent)=>{
   const element=document.fullscreenElement;
   if(event.key==='Escape'&&element&&root.current?.contains(element))void document.exitFullscreen().catch(()=>{});
  };
  document.addEventListener('fullscreenchange',changed);
  document.addEventListener('keydown',exit);
  return()=>{
   document.removeEventListener('fullscreenchange',changed);
   document.removeEventListener('keydown',exit);
   clearTimeout(memberClick.current);
  };
 },[]);
 useEffect(()=>{if(focus&&!items.some(item=>item.key===focus))setFocus('')},[items,focus]);
 const hasScreen=items.some(item=>item.kind==='screen');
 useLayoutEffect(()=>{
  if(!hasScreen||compact)return;
  const room=root.current?.closest('.stage-wrapper');
  if(room)room.scrollTop=room.scrollHeight;
 },[hasScreen,compact]);
 const stageTiles=hasScreen?items.filter(item=>item.kind==='screen'):items;
 const focused=stageTiles.find(item=>item.key===focus)||stageTiles[0];
 const cameras=new Map(items.filter(item=>item.kind==='camera').map(item=>[item.peer,item]));
 const roster=members||[...new Map(items.map(item=>[item.peer,item])).values()];
 const cancelMemberClick=()=>clearTimeout(memberClick.current);
 const fullscreen=()=>{
  if(document.fullscreenElement===root.current)return document.exitFullscreen();
  return root.current?.requestFullscreen();
 };
 const inspect=(id:string)=>{
  cancelMemberClick();
  if(full)return document.exitFullscreen().then(()=>onMember(id));
  onMember(id);
 };
 if(!focused)return null;
 return <div ref={root} className={'media-wall media-wall-featured'+(hasScreen&&!compact?' media-wall-screen':'')+(compact?' compact':'')+(full?' expanded':'')} aria-label={t('多人共享画面')}>
  <MediaWallContent key={focused.key} tile={focused} full={full} fullscreen={fullscreen}
   quality={focused.local?focused.quality||defaultLiveQuality(focused.kind):qualities[focused.key]||defaultLiveQuality(focused.kind)}
   onQuality={value=>{
    if(!focused.local)setQualities(previous=>({...previous,[focused.key]:value}));
    return onQuality(focused,value);
   }}
   onMember={()=>inspect(focused.peer)}
   actions={<>
    {hasScreen&&!focused.local&&<label className="wall-volume" title={t('只调整你听到的屏幕声音')}>
     <Volume2 size={15}/>
     <input aria-label={t('屏幕共享声音音量')} type="range" min="0" max="100" value={Math.round(getShareVolume(focused.peer)*100)}
      onChange={event=>onShareVolume(focused.peer,Number(event.target.value)/100)}/>
     <output>{Math.round(getShareVolume(focused.peer)*100)}%</output>
    </label>}
    <button type="button" aria-pressed={rosterVisible} aria-label={t(rosterVisible?'收起客厅成员':'显示客厅成员')}
     title={t(rosterVisible?'收起客厅成员':'显示客厅成员')} onClick={()=>{cancelMemberClick();setRosterVisible(value=>!value)}}><Users size={16}/></button>
   </>}
   roster={rosterVisible&&<aside className="media-wall-roster" aria-label={t('语音客厅成员')}>
    <div className="media-wall-roster-title"><span><Users size={14}/>{t('客厅成员')}</span><span>{roster.length}</span></div>
    <div className="media-wall-roster-list" tabIndex={0} role="group" aria-label={t('客厅成员列表')}>
     {roster.map((member:MediaMember)=>{
      const camera=cameras.get(member.peer),tile=stageTiles.find(item=>item.peer===member.peer),selected=tile?.key===focused.key;
      const label=member.name+(member.local?t(' · 你'):'');
      return <div key={member.peer} className={'media-roster-tile'+(camera?' has-camera':'')+(selected?' is-featured':'')}
       onContextMenu={event=>openContextMenu(event,[...(tile?[{label:t('聚焦此画面'),action:()=>setFocus(tile.key)}]:[]),{label:t('成员设置'),action:()=>inspect(member.peer)}],member.name)}
       onDoubleClick={camera?event=>{
        if(event.target instanceof Element&&event.target.closest('.media-roster-focus,.media-roster-camera-fullscreen'))return;
        cancelMemberClick();
        const preview=event.currentTarget.querySelector('.media-roster-camera');
        if(preview)toggleCameraFullscreen(preview);
       }:undefined}>
       {camera&&<MemberCamera tile={camera} cancelMemberClick={cancelMemberClick}/>}
       <button type="button" className="media-roster-person" aria-label={t('成员设置 ')+label} title={label} onClick={event=>{
        cancelMemberClick();
        if(!camera||event.detail===0)void inspect(member.peer);
        else if(event.detail===1)memberClick.current=setTimeout(()=>{void inspect(member.peer)},cameraDoubleClickDelay);
       }}>
        <span className="media-roster-avatar" aria-hidden="true">{member.avatar?<img src={member.avatar} alt="" loading="lazy"/>:member.name.slice(0,1).toUpperCase()}</span>
        <span className="media-roster-name">{label}</span>
        <MicrophoneIcon peer={member.peer} enabled={!!member.mic} size={13}/>
       </button>
       {tile&&<button type="button" className="media-roster-focus" aria-pressed={selected} aria-label={t('聚焦 ')+member.name+' · '+t(hasScreen?'共享屏幕':'摄像头')}
        title={t(hasScreen?'共享屏幕':'摄像头')} onClick={()=>setFocus(tile.key)}>{hasScreen?<Monitor size={14}/>:<Camera size={14}/>}</button>}
      </div>;
     })}
    </div>
   </aside>}
  />
 </div>;
}
