'use client';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {Megaphone,X} from 'lucide-react';
import {fileApi} from '../../lib/client-files';
import {tr as t} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';
import {AnnouncementText} from './AnnouncementText';

export type AnnouncementLink={id:string,group:string};
type Notice={title:string,content:string,author_name:string,formatting?:unknown,tasks?:unknown[]};

export function AnnouncementCitation({room,reference}:{room:string,reference:AnnouncementLink}){
 const [open,setOpen]=useState(false),[notice,setNotice]=useState<Notice|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  if(!open)return;
  let active=true;
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false)}};
  document.addEventListener('keydown',key,true);
  void fileApi('room/announcement?'+new URLSearchParams({room,group:reference.group,noticeId:reference.id})).then(result=>{if(active)setNotice(result.announcement)}).catch(e=>{if(active)setError(t(e.message))});
  return()=>{active=false;document.removeEventListener('keydown',key,true)};
 },[open,room,reference.id,reference.group]);
 return <><button className="quoted-message announcement-citation" onClick={()=>{setNotice(null);setError('');setOpen(true)}}><Megaphone size={15}/><strong>{t('公告引用')}</strong><span>{t('查看原公告')}</span></button>
  {open&&createPortal(<div className="workspace-dialog-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false)}}><section className="workspace-dialog announcement-citation-dialog" role="dialog" aria-modal="true" aria-label={t('查看原公告')}><div className="workspace-dialog-header"><Megaphone size={20}/><h2>{t('查看原公告')}</h2><button autoFocus className="icon-btn" aria-label={t('关闭')} onClick={()=>setOpen(false)}><X size={18}/></button></div>
   {notice?<><strong>{notice.title||t(notice.content?'频道公告':'频道任务')}</strong><small>{notice.author_name}</small>{notice.content&&<p><AnnouncementText content={notice.content} formatting={notice.formatting}/></p>}{!!notice.tasks?.length&&<small>{t('附有 {0} 项待办',notice.tasks.length)}</small>}</>:error?<p role="alert">{error}</p>:<p role="status"><LoadingRing size={15}/> {t('正在加载公告…')}</p>}
  </section></div>,document.body)}
 </>;
}
