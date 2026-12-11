"use client";
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Megaphone,X,Pencil,RefreshCw,Check,Plus,Trash2,ChevronDown,Quote,ClipboardList} from 'lucide-react';
import {fileApi} from '../../lib/client-files';
import {tr as t,getLanguage} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';
import type {AnnouncementLink} from './AnnouncementCitation';
import {useLanguage} from './LanguageSettings';
import {AnnouncementEditor,type NoticeTaskDraft} from './AnnouncementEditor';
import {AnnouncementText,type NoticeRun} from './AnnouncementText';

type Notice={id:string,revision:number,title:string,content:string,author_name:string,editor_name?:string,published:number,created:number,unread:boolean,formatting?:NoticeRun[],tasks?:NoticeTaskDraft[]};
type Board={version:number,announcements:Notice[],total:number,unreadCount:number,canEdit:boolean,hasMore:boolean,nextCursor:any,tasksEnabled?:boolean,canManageTasks?:boolean};
const normalize=(v:any):Board=>v.version===2?v:{...v,version:1,announcements:v.announcement?[{...v.announcement,id:'legacy',created:v.announcement.published,unread:v.unread}]:[],total:v.announcement?1:0,unreadCount:v.unread?1:0,hasMore:false,nextCursor:null};
export function ChannelAnnouncement({room,account,onError,request,inline=false,group='',label,muted=false,onQuote,taskBoard}:{room:{id:string,name:string},account:string,onError:(s:string)=>void,request?:(data?:any)=>Promise<any>,inline?:boolean,group?:string,label?:string,muted?:boolean,onQuote?:(link:AnnouncementLink,title:string)=>void,taskBoard?:ReactNode}){
 useLanguage();
 const [data,setData]=useState<Board|null>(null),[opened,setOpened]=useState(false),[editing,setEditing]=useState<Notice|'new'|null>(null),[deleting,setDeleting]=useState<Notice|null>(null);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(''),[view,setView]=useState('all');
 const epoch=useRef(0),serial=useRef(0),seen=useRef(new Set<string>()),dialog=useRef<HTMLElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const current=useRef({data,opened,editing,deleting,busy,view});current.current={data,opened,editing,deleting,busy,view};
 const silent=useRef(muted);silent.current=muted;
 const call=async(values:any={})=>{
  const mutation=!!values.action||Object.hasOwn(values,'content'),payload={version:2,...(group?{group}:{}),...values};
  const v=await(request?request(payload):fileApi(mutation?'room/announcement':'room/announcement?'+new URLSearchParams({room:room.id,...payload}),mutation?{room:room.id,...payload}:undefined));
  return normalize(v);
 };
 const markShown=(value:Board)=>value.announcements.forEach(a=>seen.current.add(a.id+':'+a.revision));
 const close=()=>{if(current.current.busy)return;setOpened(false);setEditing(null);setDeleting(null);setError('');trigger.current?.focus()};
 async function load(manual=false,more=false,force=false){
  const state=current.current;if(!manual&&(state.busy||state.editing||state.deleting))return;
  const stamp=epoch.current,ticket=++serial.current,mode=manual?'all':state.opened?state.view:'unread';
  if(manual){setOpened(true);setView('all');setEditing(null);setDeleting(null)}
  if(manual||more||force)setLoading(true);
  try{
   const value=await call({view:mode,...(more?state.data?.nextCursor:{})});
   if(stamp!==epoch.current||ticket!==serial.current)return;
   const next=more?{...value,announcements:[...(state.data?.announcements||[]),...value.announcements].filter((a,i,all)=>all.findIndex(b=>b.id===a.id)===i)}:value;
   setData(next);setError('');
   if(manual||state.opened)markShown(next);
   else if(!silent.current&&!value.canEdit&&value.announcements.some(a=>a.unread&&!seen.current.has(a.id+':'+a.revision))){setView('unread');setOpened(true);markShown(value)}
  }catch(e){if(stamp!==epoch.current||ticket!==serial.current)return;if(manual||state.opened)setError((e as Error).message||t('频道公告暂不可用，请稍后重试'))}
  finally{if(stamp===epoch.current&&ticket===serial.current)setLoading(false)}
 }
 useEffect(()=>{
  epoch.current++;serial.current++;seen.current.clear();setData(null);setOpened(false);setEditing(null);setDeleting(null);setBusy(false);setLoading(false);setError('');
  current.current={data:null,opened:false,editing:null,deleting:null,busy:false,view:'all'};void load(inline);
  const refresh=()=>void load(),wake=()=>{if(!document.hidden&&(inline||!current.current.opened))void load()},timer=setInterval(wake,15000);
  window.addEventListener('tongpin-announcement',refresh);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);
  return()=>{epoch.current++;serial.current++;clearInterval(timer);window.removeEventListener('tongpin-announcement',refresh);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake)};
 },[room.id,account,group,inline]);
 useEffect(()=>{
  if(!opened||inline)return;const previous=document.activeElement as HTMLElement;dialog.current?.focus();
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(!current.current.busy){if(current.current.editing)setEditing(null);else if(current.current.deleting)setDeleting(null);else close()}}else if(e.key==='Tab'){
   const nodes=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')||[]).filter(n=>n.offsetParent!==null),first=nodes[0],last=nodes.at(-1);
   if(e.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){e.preventDefault();last?.focus()}else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===dialog.current)){e.preventDefault();first?.focus()}
  }};document.addEventListener('keydown',key,true);return()=>{document.removeEventListener('keydown',key,true);if(previous?.isConnected)previous.focus()};
 },[opened,inline]);
 async function mutate(values:any,done?:(next:Board)=>void){
  if(current.current.busy)return;current.current.busy=true;setBusy(true);setError('');const stamp=epoch.current;++serial.current;
  try{const next=await call({...values,view:current.current.view});if(stamp!==epoch.current)return;setData(next);markShown(next);done?.(next);window.dispatchEvent(new Event('tongpin-announcement'))}
  catch(e){if(stamp===epoch.current){setError((e as Error).message);onError((e as Error).message)}}
  finally{if(stamp===epoch.current){current.current.busy=false;setBusy(false);setLoading(false)}}
 }
 async function acknowledge(){
  if(!data||busy)return;const items=data.announcements.filter(a=>a.unread).map(a=>({id:a.id,revision:a.revision}));
  if(!items.length){if(!inline)close();return}
  // The unread view advances one page at a time. Manual browsing may display several pages.
  const stamp=epoch.current;current.current.busy=true;setBusy(true);setError('');++serial.current;
  try{let next:Board=data;
   if(data.version<2)next=await call({action:'read',revision:items[0].revision});
   else for(let i=0;i<items.length;i+=20)next=await call({action:'readMany',items:items.slice(i,i+20),view:'unread'});
   if(inline)next=await call({view:'all'});
   if(stamp!==epoch.current)return;setData(next);markShown(next);
   window.dispatchEvent(new Event('tongpin-channel-activity'));
   if(inline)setView('all');else if(next.unreadCount&&next.announcements.length)setView('unread');else setOpened(false);
  }catch(e){if(stamp===epoch.current)setError((e as Error).message)}finally{if(stamp===epoch.current){current.current.busy=false;setBusy(false);setLoading(false)}}
 }
 function edit(a:Notice|'new'){setEditing(a);setDeleting(null);setError('')}
 const format=(time:number)=>new Date(time).toLocaleString(getLanguage(),{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
 const canManage=!!data?.canEdit,legacy=(data?.version||2)<2;
 return <>{!inline&&<button ref={trigger} className="button outline announcement-trigger" aria-label={t('查看频道公告')} onClick={()=>void load(true)}><Megaphone size={16}/>{t('频道公告')}{!!data?.unreadCount&&<i aria-label={t('有未读公告')}/>}</button>}
 {opened&&<div className={inline?'workspace-inline-board':'announcement-overlay'}><section ref={dialog} tabIndex={-1} className="announcement-dialog announcement-board" role={inline?'region':'dialog'} aria-modal={inline?undefined:true} aria-label={label||t('频道公告')}>
  <header className="announcement-board-header"><span className="announcement-emblem"><Megaphone size={24}/></span><div className="announcement-heading"><small>{room.name}</small><h2>{editing?t(editing==='new'?'发布新公告':'编辑频道公告'):label||t('频道公告')}</h2><p>{editing?t('发布后，成员会收到未读提醒'):t('共 {0} 条公告',data?.total||0)}</p></div>{!inline&&<button className="icon-btn" aria-label={t('关闭公告')} disabled={busy} onClick={close}><X size={20}/></button>}</header>
  {error&&<div className="announcement-error" role="alert">{t(error)}<button className="text-button" disabled={busy||loading} onClick={()=>{setEditing(null);setDeleting(null);void load(false,false,true)}}><RefreshCw size={14}/>{t('刷新')}</button></div>}
  {editing?<AnnouncementEditor key={editing==='new'?'new':editing.id} initial={editing==='new'?undefined:editing} rich={!!data?.tasksEnabled} canManageTasks={!!data?.canManageTasks} busy={busy}
   onCancel={()=>setEditing(null)} onSubmit={draft=>{if(canManage)void mutate({...(!legacy?{action:editing==='new'?'create':'update',id:editing==='new'?undefined:editing.id}:{}),...draft,expectedRevision:editing==='new'?0:editing.revision},()=>setEditing(null))}}/>:<>
   <div className="announcement-toolbar"><span>{t(view==='unread'?'未读公告':'全部公告')}{!!data?.unreadCount&&<b>{data.unreadCount}</b>}</span><div><button className="icon-btn" title={t('刷新公告')} aria-label={t('刷新公告')} disabled={busy||loading} onClick={()=>void load(false,false,true)}>{loading?<LoadingRing size={16}/>:<RefreshCw size={16}/>}</button>{canManage&&<button className="button announcement-new" disabled={busy||loading} onClick={()=>edit(legacy&&data?.announcements[0]?data.announcements[0]:'new')}><Plus size={16}/>{t(legacy&&data?.total?'编辑频道公告':'发布新公告')}</button>}</div></div>
   {legacy&&<p className="announcement-legacy">{t('升级频道主机后，可发布和管理多条公告。')}</p>}
   <div className="announcement-list" aria-busy={loading}>
    {data?.tasksEnabled&&taskBoard}
    {!data&&loading?<div className="announcement-empty" role="status"><LoadingRing size={25}/><p>{t('正在加载公告…')}</p></div>:!data?.announcements.length?<div className="announcement-empty"><Megaphone size={35}/><h3>{t(view==='unread'?'没有未读公告':'还没有频道公告')}</h3><p>{t(canManage?'发布一条公告，让大家及时了解频道动态。':'房主或管理员发布的公告会显示在这里。')}</p></div>:data.announcements.map(a=><article className={'announcement-card'+(a.unread?' is-unread':'')} data-announcement-id={a.id} key={a.id}>
     <div className="announcement-card-heading"><span className="announcement-author-avatar">{(a.author_name||'?').slice(0,1)}</span><div><strong>{a.author_name||t('频道成员')}</strong><time dateTime={new Date(a.created).toISOString()}>{format(a.created)}{a.revision>1&&<em title={(a.editor_name||a.author_name)+' · '+format(a.published)}>{t('已编辑')}</em>}</time></div>{a.unread&&<span className="announcement-unread">{t('未读')}</span>}{(canManage||onQuote&&!legacy)&&<div className="announcement-card-actions">{onQuote&&!legacy&&<button className="icon-btn" aria-label={t('引用公告')} title={t('引用到聊天')} onClick={()=>{if(!inline)close();onQuote({id:a.id,group},a.title)}}><Quote size={15}/></button>}{canManage&&<><button className="icon-btn" aria-label={t('编辑公告 {0}',a.title||t('频道公告'))} title={t('编辑公告')} disabled={busy} onClick={()=>edit(a)}><Pencil size={16}/></button>{!legacy&&<button className="icon-btn announcement-delete" aria-label={t('删除公告 {0}',a.title||t('频道公告'))} title={t('删除公告')} disabled={busy} onClick={()=>{setDeleting(a);setError('')}}><Trash2 size={16}/></button>}</>}</div>}</div>
     {(a.title||!a.content)&&<h3>{a.title||t('频道任务')}</h3>}{a.content&&<div className="announcement-body"><AnnouncementText content={a.content} formatting={a.formatting}/></div>}
     {!!a.tasks?.length&&<span className="announcement-task-count"><ClipboardList size={14}/>{t('附有 {0} 项待办',a.tasks.length)}</span>}
     {deleting?.id===a.id&&<div className="announcement-delete-confirm" role="alert"><p>{t(a.tasks?.length?'删除这条公告也会删除附带的待办及完成记录。':'确定删除这条公告？所有成员将无法再查看。')}</p><div><button className="button outline" disabled={busy} onClick={()=>setDeleting(null)}>{t('取消')}</button><button className="button danger" disabled={busy} aria-busy={busy} onClick={()=>void mutate({action:'delete',id:a.id,expectedRevision:deleting.revision,confirmed:true},()=>setDeleting(null))}>{busy?<LoadingRing size={14}/>:<Trash2 size={14}/>} {t('确认删除')}</button></div></div>}
    </article>)}
    {data?.hasMore&&view==='all'&&<button className="text-button announcement-more" disabled={busy||loading} onClick={()=>void load(false,true,true)}>{loading?<LoadingRing size={16}/>:<ChevronDown size={16}/>} {t('加载更多公告')}</button>}
   </div>
   {(!inline||data?.announcements.some(a=>a.unread))&&<footer className="announcement-board-footer"><p>{t('确认后不再弹出；可随时在频道公告中查看。')}</p><button className="button" disabled={busy||loading} aria-busy={busy} onClick={()=>void acknowledge()}>{busy?<LoadingRing size={16}/>:<Check size={16}/>} {t(view==='unread'&&data?.hasMore?'我知道了，继续查看':'我知道了')}</button></footer>}
  </>}
 </section></div>}</>;
}
