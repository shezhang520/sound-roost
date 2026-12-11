'use client';
import {useEffect,useRef,useState} from 'react';
import {LoadingRing} from './LoadingRing';
import {watchFramePreview} from '../../lib/watch-preview.mjs';
import {tr as t} from '../../lib/language.mjs';
export function WatchSeekPreview({source,time,position,label,canLoad,onBusy,blocked=false}:{source:{url:string,kind:string}|null,time:number|null,position:number,label:string,canLoad:()=>boolean,onBusy:(value:boolean)=>void,blocked?:boolean}){
 const [frame,F]=useState<{time:number,image:string}>({time:-1,image:''}),api=useRef<ReturnType<typeof watchFramePreview>|null>(null),callbacks=useRef({canLoad,onBusy});callbacks.current={canLoad,onBusy};
 useEffect(()=>{if(!source)return;const p=watchFramePreview(source,{onFrame:F,canLoad:()=>callbacks.current.canLoad(),onBusy:(value:boolean)=>callbacks.current.onBusy(value)});api.current=p;return()=>{p.close();api.current=null}},[source?.url,source?.kind]);
 useEffect(()=>{if(blocked)api.current?.suspend();else api.current?.request(time)},[time,source?.url,blocked]);
 if(time===null)return null;const image=frame.time===Math.floor(time)?frame.image:'';
 return <div className="watch-seek-preview" style={{left:`clamp(98px, ${position}%, calc(100% - 98px))`}} aria-label={t('进度画面预览')}><div className="watch-preview-picture">{image?<img src={image} alt={label} draggable={false}/>:<LoadingRing size={20}/>}</div><time>{label}</time></div>;
}
