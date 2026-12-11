'use client';
import {tr as lt} from "../../lib/language.mjs";

import {useEffect,useRef,useState} from 'react';import {Check} from 'lucide-react';
import {LoadingRing} from './LoadingRing';import {waitForResolution} from '../../lib/view-resolution';
export function useResolutionNotice(){const[notice,setNotice]=useState<{state:string,text:string}|null>(null),attempt=useRef<AbortController|null>(null),clear=useRef<ReturnType<typeof setTimeout>|null>(null);useEffect(()=>()=>{attempt.current?.abort();if(clear.current)clearTimeout(clear.current)},[]);
 async function change(value:string,apply:()=>Promise<void>|void,getVideo:()=>HTMLVideoElement|null,expectedHeight?:number,tolerance=0){
  attempt.current?.abort();if(clear.current)clearTimeout(clear.current);
  const controller=new AbortController();attempt.current=controller;
  setNotice({state:'waiting',text:lt("正在更改分辨率")+(value==='original'?lt(" · 原片画质"):' · '+value+'p')+'…'});
  try{
   await apply();
   await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   if(controller.signal.aborted)return;
   const video=getVideo();
   if(!video)throw Error(lt("共享画面尚未就绪，请稍后重试"));
   const actual=await waitForResolution(video,expectedHeight?String(expectedHeight):value,controller.signal,12000,tolerance);
   if(controller.signal.aborted)return;
   setNotice({state:'success',text:lt('已切换至 {0} × {1}（{1}p）',actual.width,actual.height)});
  }catch(error){if(!controller.signal.aborted)setNotice({state:'error',text:(error as Error).message})}
  if(!controller.signal.aborted)clear.current=setTimeout(()=>setNotice(null),6500);
 }
 const waiting=notice?.state==='waiting';
 const content=notice?<div role="status" aria-live="polite" className={'quality-feedback '+notice.state}>{waiting?<LoadingRing size={15}/>:notice.state==='success'?<Check size={15}/>:null}<span>{lt(notice.text)}</span></div>:null;
 return{change,content,waiting};
}
