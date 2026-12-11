'use client';

import {useEffect,useRef,type KeyboardEvent,type PointerEvent} from 'react';
import {tr as t} from '../../lib/language.mjs';

const preference='tp_workspace_panel_width';
type PanelSize={width:number,min:number,max:number};
type Drag=PanelSize&{x:number,next:number,moved:boolean};

function panelSize(divider:HTMLElement):PanelSize{
 const root=divider.parentElement!;
 const [left,,right]=getComputedStyle(root).gridTemplateColumns.split(' ').map(parseFloat);
 const min=236;
 return {width:right,min,max:Math.max(min,Math.min(500,Math.floor(root.clientWidth-left-480)))};
}
function announce(divider:HTMLElement,size:PanelSize){
 divider.setAttribute('aria-valuemin',String(size.min));
 divider.setAttribute('aria-valuemax',String(size.max));
 divider.setAttribute('aria-valuenow',String(Math.round(size.width)));
}
function apply(divider:HTMLElement,size:PanelSize,value:number){
 const width=Math.max(size.min,Math.min(size.max,Math.round(value)));
 divider.parentElement?.style.setProperty('--workspace-panel-preference',width+'px');
 announce(divider,{...size,width});
 return width;
}
function save(width:number){
 try{localStorage.setItem(preference,String(width))}catch{}
}
function autoFit(divider:HTMLElement){
 divider.parentElement?.style.removeProperty('--workspace-panel-preference');
 try{localStorage.removeItem(preference)}catch{}
 announce(divider,panelSize(divider));
}

export function WorkspacePanelDivider(){
 const element=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null);
 useEffect(()=>{
  const divider=element.current!;
  try{
   const stored=Number(localStorage.getItem(preference));
   if(stored>=236&&stored<=500)divider.parentElement?.style.setProperty('--workspace-panel-preference',stored+'px');
  }catch{}
  const update=()=>{if(divider.offsetWidth)announce(divider,panelSize(divider))};
  const root=divider.parentElement!;
  const observer=new ResizeObserver(update);
  const main=root.querySelector(':scope > .main');
  if(main)observer.observe(main);
  observer.observe(root);
  update();
  return()=>{root.classList.remove('workspace-panel-resizing');observer.disconnect()};
 },[]);
 function start(event:PointerEvent<HTMLDivElement>){
  if(event.button!==0||!event.isPrimary)return;
  event.preventDefault();
  const divider=event.currentTarget,size=panelSize(divider);
  drag.current={...size,x:event.clientX,next:size.width,moved:false};
  divider.setPointerCapture(event.pointerId);
  divider.parentElement?.classList.add('workspace-panel-resizing');
 }
 function move(event:PointerEvent<HTMLDivElement>){
  const active=drag.current;
  if(!active||!active.moved&&Math.abs(active.x-event.clientX)<2)return;
  active.moved=true;
  active.next=apply(event.currentTarget,active,active.width+active.x-event.clientX);
 }
 function finish(event:PointerEvent<HTMLDivElement>){
  if(!drag.current)return;
  if(drag.current.moved)save(drag.current.next);
  drag.current=null;
  event.currentTarget.parentElement?.classList.remove('workspace-panel-resizing');
 }
 function keyboard(event:KeyboardEvent<HTMLDivElement>){
  if(event.key==='Enter'||event.key===' '){event.preventDefault();autoFit(event.currentTarget);return}
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const divider=event.currentTarget,size=panelSize(divider),step=event.shiftKey?32:16;
  const next=event.key==='Home'?size.min:event.key==='End'?size.max:size.width+(event.key==='ArrowLeft'?step:-step);
  save(apply(divider,size,next));
 }
 return <div ref={element} className="workspace-panel-divider" role="separator" aria-orientation="vertical" aria-label={t('调整右栏宽度')} title={t('拖动调整右栏宽度，双击自动适配')} tabIndex={0} onFocus={e=>announce(e.currentTarget,panelSize(e.currentTarget))} onDoubleClick={e=>autoFit(e.currentTarget)} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={keyboard}/>;
}
