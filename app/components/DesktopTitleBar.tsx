'use client';

import {useEffect,useRef,useState,type CSSProperties,type PointerEvent,type ReactNode} from 'react';
import {ArrowLeft,ArrowRight,AudioLines,CheckCheck,CircleHelp,Globe2,Inbox,Megaphone,MessageCircle,Minus,Square,Copy,Timer,Trash2,Type,X,AtSign,ChevronRight} from 'lucide-react';
import {tr as t,getLanguage} from '../../lib/language.mjs';
import {countdownLabel,type BuiltinShortcut,type CaptionWidget,type WidgetId} from '../../lib/desktop-caption.mjs';
import {DesktopWeather,type useDesktopWeather} from './DesktopWeather';
import {shortcuts,type CaptionLayout,type CaptionPet,type Shortcut} from './DesktopShortcuts';
import {CaptionPetLane} from './DesktopCaptionPet';
import type {Skin} from './DesktopSkinSprite';

type Bridge={postMessage:(message:Record<string,string>)=>void,addEventListener:(event:string,handler:EventListener)=>void,removeEventListener:(event:string,handler:EventListener)=>void};
declare global {interface Window {__tongpinChrome?:boolean}}
const native=()=>window.__tongpinChrome?(window as any).chrome?.webview as Bridge|undefined:undefined;
export function desktopCommand(action:string,fields:Record<string,string>={}){
 native()?.postMessage({type:'tongpin-chrome',action,...fields});
}
export type CompanionPreferences={size:number,pinned:boolean,locked:boolean,dim:boolean,portrait:boolean,dance:boolean,playerHover:boolean,clock:boolean};
const defaultCompanion:CompanionPreferences={size:100,pinned:false,locked:false,dim:true,portrait:true,dance:true,playerHover:true,clock:false};
export function setCompanionPreference(key:keyof CompanionPreferences,value:number|boolean){
 desktopCommand('companion-preference',{key,value:String(value)});
}
export function useDesktopChrome(){
 const [state,setState]=useState({available:false,companion:false,nativeCompanion:false,companionVisible:false,maximized:false,companionPreferences:defaultCompanion});
 useEffect(()=>{
  const bridge=native();if(!bridge)return;
  const listener=(event:Event)=>{
   const value=(event as MessageEvent).data;
   if(value?.type==='tongpin-chrome-state')setState({available:true,companion:!!value.companion,nativeCompanion:value.nativeCompanion===true,
    companionVisible:!!value.companion&&value.companionVisible!==false,maximized:!!value.maximized,
    companionPreferences:{pinned:value.pinned===true,locked:value.companionLocked===true,
     dim:value.companionDim!==false,portrait:value.companionPortrait!==false,
     dance:value.companionDance!==false,playerHover:value.companionPlayerHover!==false,clock:value.companionClock===true,
     size:[80,100,125].includes(value.companionSize)?value.companionSize:100}});
  };
  setState(previous=>({...previous,available:true}));
  bridge.addEventListener('message',listener);
  desktopCommand('state');
  return()=>bridge.removeEventListener('message',listener);
 },[]);
 return state;
}
export function onDesktopMessage(type:string,callback:(value:any)=>void){
 const bridge=native();
 const listener=(event:Event)=>{
  const value=(event as MessageEvent).data;
  if(value?.type===type)callback(value);
 };
 bridge?.addEventListener('message',listener);
 return()=>bridge?.removeEventListener('message',listener);
}
export function PetMark(){return <span className="pet-mark" aria-hidden="true"/>}

type FeedReading={value:string|null,updatedAt:number|null,nextAt:number,error:boolean};
type FeedWidget=Extract<CaptionWidget,{kind:'feed'}>;

function FeedTitleWidget({widget}:{widget:FeedWidget}){
 const [reading,setReading]=useState<FeedReading|null>(null);
 const {id,url,field,interval}=widget;
 useEffect(()=>{
  let active=true,pending=false,timer:ReturnType<typeof setTimeout>|undefined;
  setReading(null);
  async function refresh(){
   if(!active||pending||document.hidden)return;
   const fetchFeed=(window.tongpin as unknown as {desktopCaptionFeed?:(id:WidgetId)=>Promise<FeedReading>})?.desktopCaptionFeed;
   if(!fetchFeed)return;
   pending=true;
   let delay=60_000;
   try{
    const next=await fetchFeed(id);
    if(active)setReading(next);
    delay=Math.max(1000,next.nextAt-Date.now());
   }catch{
    if(active)setReading(previous=>({value:previous?.value??null,updatedAt:previous?.updatedAt??null,nextAt:0,error:true}));
   }finally{
    pending=false;
    if(active&&!document.hidden)timer=setTimeout(refresh,delay);
   }
  }
  function wake(){
   clearTimeout(timer);
   void refresh();
  }
  wake();
  window.addEventListener('tongpin-desktop-bridge-ready',wake);
  document.addEventListener('visibilitychange',wake);
  return ()=>{
   active=false;
   clearTimeout(timer);
   window.removeEventListener('tongpin-desktop-bridge-ready',wake);
   document.removeEventListener('visibilitychange',wake);
  };
 },[id,url,field,interval]);
 const status=reading?.error?t('暂时无法刷新'):reading?.updatedAt?
  new Date(reading.updatedAt).toLocaleTimeString(getLanguage()):t('正在获取数据');
 const value=reading?.value??(reading?.error?'—':'…');
 const detail=[widget.title,new URL(url).hostname,reading?.value,status].filter(Boolean).join(' · ');
 return <span className="desktop-title-widget" data-caption-shortcut={id} data-feed-stale={reading?.error||undefined} title={detail}>
  <Globe2 size={14}/><span aria-label={detail}>{value}</span>
 </span>;
}

function TitleWidget({widget}:{widget:Exclude<CaptionWidget,{kind:'feed'}>}){
 const [now,setNow]=useState(Date.now);
 const deadline=widget.kind==='countdown'?widget.endAt:null;
 useEffect(()=>{
  setNow(Date.now());
  if(deadline===null||deadline<=Date.now())return;
  const timer=setInterval(()=>{
   const current=Date.now();
   setNow(current);
   if(current>=deadline)clearInterval(timer);
  },1000);
  return()=>clearInterval(timer);
 },[deadline]);
 const countdown=deadline===null?null:countdownLabel(deadline,now);
 const content=widget.kind==='text'?widget.text:countdown?.seconds===0?t('已结束'):countdown?.days?t('{0} 天',countdown.days):countdown?.rest;
 const detail=widget.kind==='text'?widget.text:new Date(widget.endAt).toLocaleString(getLanguage());
 return <span className="desktop-title-widget" data-caption-shortcut={widget.id} title={widget.title+' · '+detail}>
  {widget.kind==='countdown'?<Timer size={14}/>:<Type size={14}/>}
  <span aria-label={widget.title+' · '+content}>{content}</span>
 </span>;
}

export type InboxEntry={id:string,kind:'mention'|'mention-all'|'member-left'|'member-removed'|'member-departed'|'removed'|'deleted'|'left',channel:string,title:string,group:string,message:number,actor:string,preview:string,at:number,read:number,saved?:string};
type InboxData={items:InboxEntry[],unread:number,dismissed?:string[],actionRead?:string[]};
export type ActionInboxEntry={
 id:string;kind:'friend';title:string;detail?:string;count?:number;revision?:string;
 open:()=>void|Promise<void>;respond?:(accept:boolean)=>void|Promise<void>;
};
type InboxRequest={read?:string,clear?:string[],remove?:string,removeAction?:string,readAction?:string};
type InboxRPC=(input?:InboxRequest)=>Promise<InboxData>;
const empty:InboxData={items:[],unread:0};
export function useDesktopInbox(account:string,enabled:boolean){
 const [data,setData]=useState<{account:string,value:InboxData}|null>(null);
 const pending=useRef<Promise<InboxData>|null>(null);
 const current=useRef(account);current.current=account;
 async function refresh(request?:InboxRequest){
  const inbox=(window.tongpin as any)?.desktopNotices as InboxRPC|undefined;
  if(!inbox||!account||!enabled)return;
  if(pending.current){
   if(!request)return;
   await pending.current.catch(()=>{});
   if(current.current!==account)return;
  }
  const job=inbox(request||{});
  pending.current=job;
  try{const value=await job;if(current.current===account&&pending.current===job)setData({account,value})}
  finally{if(pending.current===job)pending.current=null}
 }
 useEffect(()=>{
  if(!enabled||!account)return;
  const poll=()=>{if(!document.hidden)void refresh().catch(()=>{})};
  poll();
  const timer=setInterval(poll,4000);
  window.addEventListener('tongpin-saved-changed',poll);window.addEventListener('focus',poll);
  document.addEventListener('visibilitychange',poll);
  return()=>{
   clearInterval(timer);pending.current=null;
   window.removeEventListener('tongpin-saved-changed',poll);window.removeEventListener('focus',poll);
   document.removeEventListener('visibilitychange',poll);
  };
 },[account,enabled]);
 return {data:data?.account===account?data.value:empty,refresh};
}
const isMention=(item:InboxEntry)=>item.kind==='mention'||item.kind==='mention-all';
const dismissalKey=(item:ActionInboxEntry)=>item.id+'|'+(item.revision??item.count??'');
function entryTitle(item:InboxEntry){
 switch(item.kind){
  case 'mention':return t('{0} @了你',item.actor);
  case 'mention-all':return t('{0} @了全体成员',item.actor);
  case 'member-left':return t('{0} 退出了频道',item.actor);
  case 'member-removed':return t('{0} 被移出了频道',item.actor);
  case 'member-departed':return t('{0} 已离开频道',item.actor);
  case 'left':return t('你已退出频道');
  case 'deleted':return t('频道已被删除');
  default:return t('你已被移出频道');
 }
}
type Props={title:string,maximized:boolean,blocked:boolean,account:string,inbox:ReturnType<typeof useDesktopInbox>,actions:ActionInboxEntry[],weather:ReturnType<typeof useDesktopWeather>,
 shortcutLayout:CaptionLayout,skin:Skin|null,onPetChange:(pet:CaptionPet)=>void,onShortcut:(item:Shortcut)=>void,
 canBack:boolean,canForward:boolean,onBack:()=>void,onForward:()=>void,onGuide:()=>void,onEntry:(entry:InboxEntry)=>Promise<void>,onError:(message:string)=>void};
export function DesktopTitleBar({title,maximized,blocked,account,inbox,actions,weather,shortcutLayout,skin,onPetChange,onShortcut,canBack,canForward,onBack,onForward,onGuide,onEntry,onError}:Props){
 const [open,setOpen]=useState(false),[filter,setFilter]=useState<'all'|'mention'|'membership'|'friend'>('all'),[busy,setBusy]=useState(false);
 const [confirmClear,setConfirmClear]=useState(false);
 const region=useRef<HTMLDivElement>(null),inboxButton=useRef<HTMLButtonElement>(null);
 const dragStart=useRef<{x:number,y:number,pointer:number,anchor:number,offset:number}|null>(null);
 const dismissed=new Set(inbox.data.dismissed);
 const actionRead=new Set(inbox.data.actionRead);
 const liveActions=actions.filter(item=>!dismissed.has(dismissalKey(item)));
 const actionUnread=(item:ActionInboxEntry)=>actionRead.has(dismissalKey(item))?0:item.count??1;
 const unread=inbox.data.unread+liveActions.reduce((count,item)=>count+actionUnread(item),0);
 const visibleEntries=inbox.data.items.filter(item=>filter==='all'||filter==='mention'&&isMention(item)||filter==='membership'&&!isMention(item));
 const visibleActions=liveActions.filter(item=>filter==='all'||filter===item.kind);
 useEffect(()=>{if(!open)setConfirmClear(false)},[open]);
 function toggle(){
  if(blocked||!account)return;
  if(!open)void inbox.refresh().catch(()=>{});
  setOpen(!open);
 }
 useEffect(()=>{
  if(!open)return;
  const outside=(event:Event)=>{if(!region.current?.contains(event.target as Node))setOpen(false)};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);inboxButton.current?.focus()}};
  window.addEventListener('pointerdown',outside);
  window.addEventListener('keydown',escape);
  return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape)};
 },[open]);
 useEffect(()=>{
  const shortcut=(event:KeyboardEvent)=>{
   if(blocked||!account||!event.ctrlKey||event.altKey||event.shiftKey||event.key.toLowerCase()!=='i')return;
   event.preventDefault();toggle();
  };
  window.addEventListener('keydown',shortcut);return()=>window.removeEventListener('keydown',shortcut);
 },[open,blocked,account]);
 useEffect(()=>{if(blocked||!account)setOpen(false)},[blocked,account]);
 async function read(id:string){
  setBusy(true);
  try{await inbox.refresh({read:id})}catch(error){onError((error as Error).message)}
  finally{setBusy(false)}
 }
 async function clear(){
  setBusy(true);
  try{
   await inbox.refresh({clear:liveActions.map(dismissalKey)});
   setConfirmClear(false);
   setFilter('all');
  }catch(error){onError((error as Error).message)}
  finally{setBusy(false)}
 }
 async function remove(id:string,action=false){
  if(busy)return;
  setBusy(true);
  try{await inbox.refresh(action?{removeAction:id}:{remove:id})}
  catch(error){onError((error as Error).message)}
  finally{setBusy(false)}
 }
 async function choose(item:ActionInboxEntry,accept?:boolean){
  if(busy)return;
  setBusy(true);
  try{
   if(accept===undefined)await item.open();
   else await item.respond?.(accept);
   await inbox.refresh({readAction:dismissalKey(item)});
   setOpen(false);
  }catch(error){onError((error as Error).message);}
  finally{setBusy(false);}
 }
 const tool=(label:string,icon:ReactNode,action:()=>void,disabled=false)=>(
  <button type="button" className="desktop-cap-button" title={label} aria-label={label} onClick={action} disabled={disabled}>{icon}</button>
 );
 const items=(side:'left'|'right')=>shortcutLayout[side].length>0&&
  <DesktopWeather model={weather} blocked={blocked} items={shortcutLayout[side]} onOpen={()=>setOpen(false)}
   renderShortcut={id=>{
    const widget=shortcutLayout.widgets.find(item=>item.id===id);
    if(widget)return widget.kind==='feed'?<FeedTitleWidget key={id} widget={widget}/>:<TitleWidget key={id} widget={widget}/>;
    const definition=shortcuts[id as BuiltinShortcut];
    if(!definition)return null;
    const {icon:Icon,label}=definition;
    return <button key={id} type="button" data-caption-shortcut={id} title={t(label)} aria-label={t(label)}
     disabled={blocked} onClick={()=>onShortcut(id)}><Icon size={15}/></button>;
   }}/>;
 function drag(event:PointerEvent<HTMLElement>){
  if(!event.isPrimary||event.pointerType!=='mouse'||event.button!==0||(event.target as HTMLElement).closest('button,a,input,[role="dialog"],[data-caption-interactive]'))return;
  const bounds=event.currentTarget.getBoundingClientRect();
  dragStart.current={x:event.clientX,y:event.clientY,pointer:event.pointerId,anchor:(event.clientX-bounds.left)/Math.max(1,bounds.width),offset:event.clientY-bounds.top};
 }
 return <header className="desktop-caption" data-caption-pet-track=""
  style={{'--caption-left-space':shortcutLayout.left.length,'--caption-right-space':shortcutLayout.right.length} as CSSProperties}
  onPointerDown={drag} onPointerUp={()=>{dragStart.current=null}} onPointerCancel={()=>{dragStart.current=null}} onPointerLeave={()=>{dragStart.current=null}}
 onPointerMove={event=>{
  const from=dragStart.current;
  if(from&&event.pointerId===from.pointer&&(event.buttons&1)&&Math.hypot(event.clientX-from.x,event.clientY-from.y)>=3){
   dragStart.current=null;
   desktopCommand('drag',{anchor:String(from.anchor),offset:String(from.offset)});
  }
 }} onDoubleClick={event=>{
   if(!(event.target as HTMLElement).closest('button,[role="dialog"],[data-caption-interactive]'))desktopCommand('maximize');
 }}>
   <div className="desktop-cap-side" data-caption-side="left">
    <nav className="desktop-history" aria-label={t('页面导航')}>
     {tool(t('后退'),<ArrowLeft size={16}/>,onBack,blocked||!canBack)}
     {tool(t('前进'),<ArrowRight size={16}/>,onForward,blocked||!canForward)}
    </nav>
    {items('left')}
    <CaptionPetLane side="left" pet={shortcutLayout.pet} skin={skin} weather={weather.state?.current?.kind} weatherEffects={weather.state?.current||undefined} onChange={onPetChange} disabled={blocked}/>
   </div>
   <div className="desktop-caption-title" title={title}><AudioLines size={15}/><strong>{title}</strong></div>
   <div className="desktop-cap-side is-right" data-caption-side="right">
    <CaptionPetLane side="right" pet={shortcutLayout.pet} skin={skin} weather={weather.state?.current?.kind} weatherEffects={weather.state?.current||undefined} onChange={onPetChange} disabled={blocked}/>
    {items('right')}
    <div className="desktop-cap-tools">
   <div ref={region} className="desktop-inbox-anchor">
    <button ref={inboxButton} type="button" className={'desktop-cap-button'+(open?' is-active':'')}
     aria-label={unread?t('收件箱 · {0} 条未读',unread):t('收件箱')} title={t('收件箱')} aria-expanded={open} disabled={!account||blocked} onClick={toggle}>
     <Inbox size={17}/>{unread>0&&<span className="desktop-inbox-badge">{unread>99?'99+':unread}</span>}
    </button>
    {open&&<section role="dialog" aria-label={t('收件箱')} className="desktop-inbox">
     <header><span className="desktop-inbox-icon"><Inbox size={19}/></span><h2>{t('收件箱')}</h2>
      {tool(t('频道通知标为已读'),<CheckCheck size={19}/>,()=>void read('all'),busy||!inbox.data.unread)}
      {tool(t('清空消息'),<Trash2 size={16}/>,()=>setConfirmClear(value=>!value),busy||!inbox.data.items.length&&!liveActions.length)}
      {tool(t('关闭收件箱'),<X size={16}/>,()=>setOpen(false))}
     </header>
     {confirmClear&&<div className="desktop-inbox-confirm" role="group" aria-label={t('清空收件箱里的所有通知？')}>
      <span>{t('清空收件箱里的所有通知？')}</span>
      <button type="button" autoFocus disabled={busy} onClick={()=>setConfirmClear(false)}>{t('取消')}</button>
      <button type="button" className="confirm" disabled={busy} onClick={()=>void clear()}>{t('确认清空')}</button>
     </div>}
     <div className="desktop-inbox-filters" role="group" aria-label={t('通知筛选')}>
      {([['all','全部'],['friend','好友'],['mention','提及'],['membership','频道通知']] as const).map(([value,label])=>
       <button type="button" key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{t(label)}</button>)}
     </div>
     <div className="desktop-inbox-list">
      {visibleActions.map(item=><article className="desktop-inbox-action" key={item.id}>
       <div className="desktop-inbox-row">
       <button type="button" className={'desktop-inbox-item'+(actionUnread(item)?' is-unread':'')} disabled={busy} onClick={()=>void choose(item)}>
        <span className={'desktop-inbox-item-icon '+item.kind}><MessageCircle size={17}/></span>
        <span className="desktop-inbox-text"><strong>{item.title}</strong>{item.detail&&<small>{item.detail}</small>}</span>
        <span className="desktop-inbox-meta">{item.count!=null&&item.count>1&&<b>{item.count}</b>}<ChevronRight size={14}/></span>
       </button>
       <button type="button" className="desktop-inbox-delete" aria-label={t('删除通知')} title={t('删除通知')} disabled={busy} onClick={()=>void remove(dismissalKey(item),true)}><Trash2 size={15}/></button>
       </div>
       {item.respond&&<div className="desktop-inbox-response"><button type="button" disabled={busy} onClick={()=>void choose(item,false)}>{t('拒绝')}</button>
        <button type="button" disabled={busy} onClick={()=>void choose(item,true)}>{t('同意')}</button></div>}
      </article>)}
      {visibleEntries.map(item=>
       <div className="desktop-inbox-row" key={item.id}>
       <button type="button" className={'desktop-inbox-item'+(!item.read?' is-unread':'')} disabled={busy} onClick={()=>void (async()=>{
        await read(item.id);
        if(isMention(item)){setOpen(false);await onEntry(item)}
       })().catch(error=>onError((error as Error).message))}>
        <span className={'desktop-inbox-item-icon '+(isMention(item)?'mention':item.kind)}>{isMention(item)?<AtSign size={17}/>:<Megaphone size={17}/>}</span>
        <span className="desktop-inbox-text"><strong>{entryTitle(item)}</strong><small>{item.title}{item.preview?' · '+item.preview:''}</small></span>
        <span className="desktop-inbox-meta"><time>{new Date(item.at).toLocaleDateString(getLanguage(),{month:'numeric',day:'numeric'})}</time>
         {isMention(item)&&<ChevronRight size={14}/>}</span>
       </button>
       <button type="button" className="desktop-inbox-delete" aria-label={t('删除通知')} title={t('删除通知')} disabled={busy} onClick={()=>void remove(item.id)}><Trash2 size={15}/></button>
       </div>)}
      {!visibleEntries.length&&!visibleActions.length&&
       <div className="desktop-inbox-empty"><Inbox size={30}/><p>{t('暂时没有通知')}</p></div>}
     </div>
     <p className="desktop-inbox-retention">{t('已读通知满 7 天自动清理')}</p>
    </section>}
   </div>
   {tool(t('使用指南'),<CircleHelp size={17}/>,onGuide,blocked)}
   <button type="button" className="desktop-cap-button desktop-pet-button" aria-label={t('声栖模式')} title={t('声栖模式')} disabled={blocked}
    onClick={()=>{setOpen(false);desktopCommand('companion')}}><PetMark/></button>
  </div>
  <div className="desktop-window-tools">
   {tool(t('最小化'),<Minus size={17}/>,()=>desktopCommand('minimize'))}
   {tool(t(maximized?'还原窗口':'最大化'),maximized?<Copy size={14}/>:<Square size={14}/>,()=>desktopCommand('maximize'))}
   <button type="button" className="desktop-cap-button desktop-window-close" aria-label={t('关闭窗口')} title={t('关闭窗口')} onClick={()=>desktopCommand('close')}><X size={17}/></button>
  </div>
  </div>
 </header>;
}

const resizeEdges=[[10,'left'],[11,'right'],[12,'top'],[13,'top-left'],[14,'top-right'],[15,'bottom'],[16,'bottom-left'],[17,'bottom-right']] as const;
export function DesktopResizeHandles({onResize=(edge:number)=>desktopCommand('resize',{edge:String(edge)})}:{onResize?:(edge:number)=>void}={}){
 return <div aria-hidden="true" className="desktop-resize-handles">{resizeEdges.map(([edge,position])=><i key={edge} className={position}
  onPointerDown={event=>{if(event.button===0){event.preventDefault();onResize(edge)}}}/>)}</div>;
}
