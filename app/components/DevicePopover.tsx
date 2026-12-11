'use client';
import {tr as lt,getLanguage as uiLocale} from "../../lib/language.mjs";

import {useEffect,useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import {createPortal} from 'react-dom';

export function DevicePopover({kind,anchors,onClose,children}:{kind:string,anchors:RefObject<Record<string,HTMLButtonElement|null>>,onClose:()=>void,children:(kind:string)=>ReactNode}){
 const [shown,setShown]=useState(''),[position,setPosition]=useState<{left:number,bottom:number,maxHeight:number}|null>(null);
 const panel=useRef<HTMLDivElement>(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{if(kind){setShown(kind);return}const timer=setTimeout(()=>{setShown('');setPosition(null)},160);return()=>clearTimeout(timer)},[kind]);
 useLayoutEffect(()=>{if(!shown)return;const place=()=>{const anchor=anchors.current[shown];if(!anchor)return;const rect=anchor.getBoundingClientRect(),width=Math.min(320,window.innerWidth-24);setPosition({left:Math.max(12,Math.min(window.innerWidth-width-12,rect.left+rect.width/2-width/2)),bottom:window.innerHeight-rect.top+12,maxHeight:Math.max(80,rect.top-24)})};place();window.addEventListener('resize',place);window.visualViewport?.addEventListener('resize',place);window.addEventListener('scroll',place,true);return()=>{window.removeEventListener('resize',place);window.visualViewport?.removeEventListener('resize',place);window.removeEventListener('scroll',place,true)}},[shown,anchors]);
 useEffect(()=>{if(!kind)return;const outside=(event:PointerEvent)=>{const target=event.target as Node;if(panel.current?.contains(target)||Object.values(anchors.current).some(anchor=>anchor?.contains(target)))return;close.current()};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current();anchors.current[kind]?.focus()}};document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true)}},[kind,anchors]);
 if(!shown)return null;
 return createPortal(<div key={shown} ref={panel} className="device-popover" data-open={!!kind} data-device={shown} style={{...position,visibility:position?'visible':'hidden'}}>{children(shown)}</div>,document.body);
}
