'use client';
import {useEffect,useRef,useState} from 'react';
import {Check,ChevronDown,ClipboardList} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {fileApi} from '../../lib/client-files';
import {ChannelAnnouncement} from './ChannelAnnouncement';
import {LoadingRing} from './LoadingRing';
import type {AnnouncementLink} from './AnnouncementCitation';

type Props={room:{id:string,name:string},group:string,label:string,account:string,onError:(error:string)=>void,onQuote?:(link:AnnouncementLink,title:string)=>void,request?:(body:any)=>Promise<any>,taskRequest?:(body:any)=>Promise<TaskList>};
type Task={id:string,title:string,details:string,announcementTitle?:string,done:boolean};
type TaskList={tasks:Task[],canManage:boolean};

export function AnnouncementArea(props:Props){
 return <div className="announcement-area"><ChannelAnnouncement {...props} inline taskBoard={<ChannelTasks {...props}/>}/></div>;
}

function ChannelTasks({room,group,taskRequest}:Props){
 const [data,setData]=useState<TaskList|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[completed,setCompleted]=useState(false);
 const request=useRef(taskRequest),epoch=useRef(0),working=useRef(false);request.current=taskRequest;
 function call(body?:object):Promise<TaskList>{
  const target={room:room.id,group};
  return request.current?request.current({...target,...body}):fileApi(body?'room/tasks':'room/tasks?'+new URLSearchParams(target),body?{...target,...body}:undefined);
 }
 useEffect(()=>{
  let closed=false;
  async function refresh(){
   if(working.current)return;
   const version=++epoch.current;
   try{const result=await call();if(!closed&&version===epoch.current){setData(result);setError('')}}
   catch(e){if(!closed&&version===epoch.current)setError(t((e as Error).message))}
  }
  void refresh();const timer=setInterval(()=>{if(!document.hidden)void refresh()},15000);
  const onNotice=()=>void refresh();
  window.addEventListener('tongpin-announcement',onNotice);
  return()=>{closed=true;epoch.current++;clearInterval(timer);window.removeEventListener('tongpin-announcement',onNotice)};
 },[room.id,group]);
 async function change(task:Task){
  if(working.current)return;
  const version=++epoch.current;working.current=true;setBusy(task.id);setError('');
  try{const result=await call({action:'check',id:task.id,done:!task.done});if(version===epoch.current)setData(result)}
  catch(e){if(version===epoch.current)setError(t((e as Error).message))}
  finally{working.current=false;if(version===epoch.current)setBusy('')}
 }
 const tasks=data?.tasks||[],done=tasks.filter(task=>task.done);
 if(!tasks.length&&!error)return null;
 const renderTask=(task:Task)=><article className={'channel-task-row'+(task.done?' done':'')} key={task.id}>
  <button type="button" className="channel-task-check" role="checkbox" aria-checked={task.done} aria-label={t('完成任务 {0}',task.title)} disabled={!!busy} onClick={()=>void change(task)}>{busy===task.id?<LoadingRing size={13}/>:task.done&&<Check size={15}/>}</button>
  <div><strong>{task.title}</strong>{task.details&&<p>{task.details}</p>}{task.announcementTitle&&<small>{task.announcementTitle}</small>}</div>
 </article>;
 return <details className="channel-task-board">
  <summary><span className="channel-task-emblem"><ClipboardList size={19}/></span><div><strong>{t('我的待办')}</strong><small>{t('完成进度只对自己可见')}</small></div><b>{done.length} / {tasks.length}</b><ChevronDown size={15}/></summary>
  <div className="channel-task-list">
  {!!tasks.length&&<progress aria-label={t('我的进度')} max={tasks.length} value={done.length}/>}
  {error&&<p className="channel-task-error" role="alert">{error}</p>}
  {tasks.filter(task=>!task.done).map(renderTask)}
  {!!done.length&&<><button className="channel-tasks-completed" aria-expanded={completed} onClick={()=>setCompleted(value=>!value)}><ChevronDown size={15}/>{t('已完成 {0} 项',done.length)}</button>{completed&&done.map(renderTask)}</>}
  </div>
 </details>;
}
