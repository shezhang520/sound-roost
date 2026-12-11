'use client';

import {useEffect,useRef} from 'react';
import {Check,ChevronUp} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {tr as t} from '../../lib/language.mjs';

type QualityOption={value:string,label:string,available?:boolean};
type Props={
 label:string;
 note?:string;
 selected:string;
 display:string;
 options:QualityOption[];
 open:boolean;
 busy?:boolean;
 disabled?:boolean;
 onOpen:(value:boolean)=>void;
 onQuality:(value:string)=>void;
};

export function PlayerQualityMenu({label,note,selected,display,options,open,busy,disabled,onOpen,onQuality}:Props){
 const root=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!open)return;
  const away=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))onOpen(false)};
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return;
   event.preventDefault();event.stopPropagation();onOpen(false);toggle.current?.focus();
  };
  document.addEventListener('pointerdown',away);
  document.addEventListener('keydown',escape,true);
  return()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',escape,true)};
 },[open,onOpen]);

 return <div className="watch-player-quality" ref={root}>
  <button type="button" ref={toggle} aria-label={label} aria-expanded={open} aria-haspopup="menu" aria-busy={busy||undefined}
   disabled={disabled} title={label} onClick={()=>onOpen(!open)}>
   {busy?<LoadingRing size={14}/>:null}{display}<ChevronUp size={13}/>
  </button>
  {open&&<div role="menu" aria-label={t('选择视频画质')}>
   <small>{note||t('仅影响我的画质')}</small>
   {options.map(option=><button key={option.value} type="button" role="menuitemradio" aria-checked={option.value===selected} disabled={option.available===false}
    onClick={()=>{onOpen(false);toggle.current?.focus();onQuality(option.value)}}>
    <span>{option.label}</span>{option.available===false?<small>{t('未提供')}</small>:option.value===selected?<Check size={14}/>:null}
   </button>)}
  </div>}
 </div>;
}
