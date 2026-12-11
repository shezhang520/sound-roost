'use client';

import {useEffect,useRef,useState} from 'react';

export function useDesktopHistory<T>(value:T,enabled:boolean,restore:(entry:T)=>Promise<void>,onError:(message:string)=>void){
 const history=useRef<{key:string,value:T}[]>([]),cursor=useRef(-1),moving=useRef(false);
 const [state,setState]=useState({back:false,forward:false,moving:false});
 const key=JSON.stringify(value);
 function update(){
  const next={back:cursor.current>0,forward:cursor.current>=0&&cursor.current<history.current.length-1,moving:moving.current};
  setState(previous=>previous.back===next.back&&previous.forward===next.forward&&previous.moving===next.moving?previous:next);
 }
 useEffect(()=>{
  if(!enabled||moving.current||history.current[cursor.current]?.key===key)return;
  history.current=[...history.current.slice(0,cursor.current+1),{key,value}].slice(-40);
  cursor.current=history.current.length-1;
  update();
 },[key,enabled]);
 async function move(direction:-1|1){
  const next=cursor.current+direction,entry=history.current[next];
  if(!enabled||!entry||moving.current)return;
  moving.current=true;update();
  try{await restore(entry.value);cursor.current=next}
  catch(error){onError((error as Error).message)}
  finally{moving.current=false;update()}
 }
 return {canBack:state.back&&!state.moving,canForward:state.forward&&!state.moving,move};
}
