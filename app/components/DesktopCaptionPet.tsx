'use client';

import {useRef,useState,type CSSProperties,type PointerEvent} from 'react';
import type {CaptionPet} from '../../lib/desktop-caption.mjs';
import {tr as t} from '../../lib/language.mjs';
import {SkinSprite,usePetIdle,type Skin} from './DesktopSkinSprite';
import type {WeatherEffects,WeatherKind} from './DesktopWeather';

type Side='left'|'right';

export function CaptionPetLane({side,pet,skin,weather,weatherEffects,onChange,disabled=false}:{side:Side,pet:CaptionPet,skin:Skin|null,
 weather?:WeatherKind,weatherEffects?:WeatherEffects,onChange:(pet:CaptionPet)=>void,disabled?:boolean}){
 const start=useRef<{x:number,center:number,dragged:boolean}|null>(null);
 const lastDrop=useRef(0);
 const [drag,setDrag]=useState<number|null>(null);
 const idle=usePetIdle(pet.position===side&&drag===null,weather,skin?.id);
 if(pet.position==='off')return null;
 function down(event:PointerEvent<HTMLSpanElement>){
  if(disabled||event.button!==0)return;
  event.stopPropagation();
  const box=event.currentTarget.getBoundingClientRect();
  start.current={x:event.clientX,center:box.left+box.width/2,dragged:false};
  event.currentTarget.setPointerCapture(event.pointerId);
 }
 function move(event:PointerEvent<HTMLSpanElement>){
  const from=start.current;
  if(!from)return;
  const dx=event.clientX-from.x;
  if(!from.dragged&&Math.abs(dx)<4)return;
  const track=event.currentTarget.closest('[data-caption-pet-track]')?.getBoundingClientRect();
  if(!track)return;
  from.dragged=true;
  const half=event.currentTarget.offsetWidth/2;
  setDrag(Math.max(track.left+half,Math.min(track.right-half,from.center+dx))-from.center);
 }
 function cancel(){
  start.current=null;
  setDrag(null);
 }
 function drop(event:PointerEvent<HTMLSpanElement>){
  event.stopPropagation();
  const from=start.current;
  cancel();
  if(!from?.dragged)return;
  lastDrop.current=Date.now();
  const zones=event.currentTarget.closest('[data-caption-pet-track]')?.querySelectorAll<HTMLElement>('[data-caption-pet-zone]');
  const [left,right]=Array.from(zones||[],zone=>zone.getBoundingClientRect());
  if(!left||!right)return;
  const x=from.center+event.clientX-from.x;
  const position=x<(left.right+right.left)/2?'left':'right';
  const box=position==='left'?left:right;
  const width=event.currentTarget.offsetWidth,available=box.width-width;
  const offset=available>1?Math.max(0,Math.min(100,Math.round((x-box.left-width/2)*100/available))):position===side?pet.offset:50;
  if(position!==pet.position||offset!==pet.offset)onChange({...pet,position,offset});
 }
 return <div className="desktop-caption-pet-zone" data-caption-pet-zone={side}>
  {pet.position===side&&<span className="desktop-caption-pet" data-caption-interactive="" data-sitting={pet.sitting||undefined}
   data-dragging={drag!==null||undefined} role="img" aria-label={t(pet.sitting?'标题栏桌宠，坐着':'标题栏桌宠，站着')}
   title={skin?.name||t('默认笑脸')} style={{'--pet-position':pet.offset+'%','--pet-drag':(drag??0)+'px'} as CSSProperties}
   onPointerDown={down} onPointerMove={move} onPointerUp={drop} onPointerCancel={cancel} onLostPointerCapture={cancel}
   onDoubleClick={event=>{event.stopPropagation();if(!disabled&&Date.now()-lastDrop.current>300)onChange({...pet,sitting:!pet.sitting})}}>
   <SkinSprite skin={skin} row={drag===null?'idle':'tap'} weather={weather} weatherEffects={weatherEffects} idle={idle}/>
  </span>}
 </div>;
}
