'use client';
import {useEffect,useRef,type RefObject} from 'react';

type Preference={watchVolume:number,watchMuted:boolean};
const clamp=(value:number)=>Math.max(0,Math.min(1,value));

export function useWatchAudio(videoRef:RefObject<HTMLVideoElement|null>,gain:number,blocked:boolean,instance:string,visible:boolean,preference:Preference,save:(patch:Partial<Preference>)=>void){
 const applied=useRef<{element:HTMLVideoElement,volume:number,muted:boolean}|null>(null);
 const volume=gain*preference.watchVolume,muted=blocked||preference.watchMuted;
 function apply(element:HTMLVideoElement){
  applied.current={element,volume,muted};
  if(element.volume!==volume)element.volume=volume;
  if(element.muted!==muted)element.muted=muted;
 }
 useEffect(()=>{
  const element=videoRef.current;
  if(element&&visible)apply(element);
 },[volume,muted,instance,visible]);
 function nativeVolume(effective:number,isMuted:boolean){
  if(blocked||gain<=0)return false;
  if(Math.abs(effective-volume)<.0051&&isMuted===muted)return true;
  save({watchVolume:clamp(effective/gain),watchMuted:isMuted});return true;
 }
 return{
  volume,muted,value:preference.watchVolume,locallyMuted:preference.watchMuted,
  setVolume:(value:number)=>save({watchVolume:clamp(value),...(value>0?{watchMuted:false}:{})}),
  toggleMuted:()=>save({watchMuted:!preference.watchMuted}),nativeVolume,
  onVolumeChange:(element:HTMLVideoElement)=>{
   const last=applied.current;
   if(last?.element!==element||blocked||gain<=0){apply(element);return}
   // Ignore the queued event for a programmatic write, including an event
   // delivered after switching sources or applying the global gain.
   if(element.volume===last.volume&&element.muted===last.muted)return;
   nativeVolume(element.volume,element.muted);
  },
 };
}
