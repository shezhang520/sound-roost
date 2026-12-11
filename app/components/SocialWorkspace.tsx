'use client';

import {useEffect,useMemo,useRef,useState,useSyncExternalStore,type MouseEvent,type PointerEvent} from 'react';
import {AlertCircle,BellOff,Bookmark,ChevronDown,ChevronRight,Crown,FolderClosed,FolderOpen,Hash,Home,Link,MessageCircle,MoreHorizontal,Phone,Plus,RefreshCw,Search,Settings,UserPlus,Users,X} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {copyText,openContextMenu,type MenuItem} from './ContextMenu';
import {requestRemoveFriend} from './RemoveFriend';
import {LoadingRing} from './LoadingRing';
import {friendPresenceLabel,friendPresenceState,type PresenceStatus} from './FriendPresence';

export type WorkspaceView='home'|'friends'|'channels';
export type WorkspaceFriend={key:string,name:string,online:boolean,activity?:string,status?:Exclude<PresenceStatus,'playing'>,state:string,direction?:string,unread?:number,latestUnread?:number,created?:number,uid?:string,code?:string,room?:unknown};
type ChannelState='online'|'local_online'|'offline'|'paused'|'deleted'|'checking'|'restricted'|'endpoint_changed'|'unknown';
export type ChannelAvailability={state:ChannelState,latency?:number|null,message?:string};
export type WorkspaceChannel={key:string,name:string,detail:string,availability:ChannelAvailability,membership?:'owner'|'joined',avatar?:string,online?:number,memberCount?:number,unread?:number,selected?:boolean,loading?:boolean,disabled?:boolean,saved?:boolean,actions:MenuItem[],onOpen:()=>void};
const availabilityLabels:Record<ChannelState,string>={
 online:'在线',local_online:'本机在线',offline:'离线',paused:'已停止',deleted:'频道已删除',checking:'正在检测…',restricted:'仅限局域网',endpoint_changed:'入口已失效',unknown:'状态未知',
};
function ChannelStatus({channel}:{channel:WorkspaceChannel}){
 const {state,latency,message}=channel.availability;
 const timing=(state==='online'||state==='local_online')&&typeof latency==='number'&&Number.isFinite(latency)&&latency>=0?latency+' ms':'';
 return <small className={'workspace-channel-status '+state} title={[channel.detail,message&&t(message),timing].filter(Boolean).join(' · ')}>
  <i aria-hidden="true"/>{t(availabilityLabels[state]||availabilityLabels.unknown)}{timing&&<span className="workspace-channel-latency">{timing}</span>}
 </small>;
}
type Folder={id:string,name:string};
type Prefs={friends:Folder[],channels:Folder[],friendOrder:Record<string,string>,channelOrder:Record<string,string>,muted:Record<string,boolean>,collapsed:Record<string,boolean>};
type Category='friends'|'channels';
const empty=():Prefs=>({friends:[],channels:[],friendOrder:{},channelOrder:{},muted:{},collapsed:{}});
const emptyPreferences=empty();
const orderFor=(category:Category)=>category==='friends'?'friendOrder':'channelOrder';
const mapOf=(value:any)=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const foldersOf=(value:any):Folder[]=>Array.isArray(value)?value.filter(v=>v&&typeof v.id==='string'&&typeof v.name==='string').slice(0,80):[];

function workspacePreferences(account:string){
 const key='tp-social:'+account,listeners=new Set<()=>void>();
 let value=emptyPreferences,loaded=false,dirty=false,cancelSave:(()=>void)|undefined;
 const emit=()=>listeners.forEach(listener=>listener());
 const save=()=>{
  if(!dirty)return;
  dirty=false;
  try{localStorage.setItem(key,JSON.stringify(value))}catch{}
 };
 const change=(fn:(v:Prefs)=>Prefs)=>{
  if(!account)return;
  value=fn(value);dirty=true;
  if(!cancelSave){
   const flush=()=>{cancelSave=undefined;save()};
   if(typeof window.requestIdleCallback==='function'){
    const id=window.requestIdleCallback(flush,{timeout:400});cancelSave=()=>window.cancelIdleCallback(id);
   }else{
    const id=window.setTimeout(flush,80);cancelSave=()=>window.clearTimeout(id);
   }
  }
  emit();
 };
 const mute=(key:string)=>change(v=>{const muted={...v.muted};if(muted[key])delete muted[key];else muted[key]=true;return {...v,muted}});
 return {
  subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},
  snapshot:()=>value, muted:()=>value.muted,change,mute,
  restore(){
   if(!account)return;
   if(!loaded){
    loaded=true;
    try{
     const raw=JSON.parse(localStorage.getItem(key)||'null');
     if(raw)value={friends:foldersOf(raw.friends),channels:foldersOf(raw.channels),friendOrder:mapOf(raw.friendOrder),channelOrder:mapOf(raw.channelOrder),muted:mapOf(raw.muted),collapsed:mapOf(raw.collapsed)};
    }catch{}
    emit();
   }
   window.addEventListener('pagehide',save);
   return()=>{window.removeEventListener('pagehide',save);cancelSave?.();cancelSave=undefined;save()};
  },
 };
}
export function useWorkspacePreferences(account:string){
 const store=useMemo(()=>workspacePreferences(account),[account]);
 const muted=useSyncExternalStore(store.subscribe,store.muted,()=>emptyPreferences.muted);
 useEffect(()=>store.restore(),[store]);
 return {store,muted,mute:store.mute};
}
export const workspaceKey=(code:string|undefined,id:string)=>code?'code:'+code.toUpperCase():'room:'+id;
export function Unread({count=0}:{count?:number}){
 return count>0?<b className="workspace-unread" aria-label={t('{0} 条未读消息',count)}>{count>99?'99+':count}</b>:null;
}
export const FriendGlyph=({friend,unavailable=false}:{friend:WorkspaceFriend,unavailable?:boolean})=><span aria-hidden="true" className="workspace-friend-avatar">{friend.name.slice(0,1).toUpperCase()}<i className="presence-dot" data-presence={friendPresenceState(friend,unavailable)}/></span>;

type DirectoryProps={
 category:Category,account:string,preferences:ReturnType<typeof useWorkspacePreferences>,channels:WorkspaceChannel[],
 friends:WorkspaceFriend[],chatKey?:string,chatEnabled:boolean,callEnabled:boolean,callBusy:boolean,
 linked:boolean,friendReady:boolean,friendManaged:boolean,friendError:boolean,refreshing:boolean,onChat:(friend:WorkspaceFriend)=>void,
 onCall:(friend:WorkspaceFriend)=>void,onVisit:(friend:WorkspaceFriend)=>void,onFriendSettings:()=>void,onCreate:()=>void,onJoin:()=>void,
 onRefresh:()=>void,onAddChannel?:()=>void,alwaysSearch?:boolean,
};
type Dialog={kind:'new'|'rename'|'move'|'delete',category:Category,id?:string,key?:string,name:string};
type FolderDrag={key:string,pointer:number,x:number,y:number,row:HTMLElement,folder:HTMLElement|null,moving:boolean};
function buttonMenu(event:MouseEvent<HTMLButtonElement>,items:MenuItem[],title:string){
 const box=event.currentTarget.getBoundingClientRect();
 openContextMenu({clientX:box.right,clientY:box.bottom,preventDefault:()=>event.preventDefault(),stopPropagation:()=>event.stopPropagation()},items,title);
}

export function WorkspaceNavigation({view,friends,onView,onHomeDoubleClick}:{view:WorkspaceView,friends:WorkspaceFriend[],onView:(view:WorkspaceView)=>void,onHomeDoubleClick?:()=>void}){
 const unread=friends.reduce((count,friend)=>count+(friend.state==='accepted'?(friend.unread||0):Number(friend.state==='pending'&&friend.direction==='incoming')),0);
 return <nav className="workspace-nav" aria-label={t('工作区导航')}>
  <button className={view==='home'?'active':''} aria-current={view==='home'?'page':undefined} title={t('双击返回客厅')} onClick={()=>onView('home')} onDoubleClick={onHomeDoubleClick}><Home size={17}/><span>{t('我的客厅')}</span></button>
  <button className={view==='friends'?'active':''} aria-current={view==='friends'?'page':undefined} onClick={()=>onView('friends')}><Users size={17}/><span>{t('我的好友')}</span><Unread count={unread}/></button>
 </nav>;
}

export function WorkspaceDirectory(props:DirectoryProps){
 const {category,account,preferences,channels,friends,chatKey}=props, {store}=preferences;
 const {change,mute}=store,value=useSyncExternalStore(store.subscribe,store.snapshot,()=>emptyPreferences);
 const [dialog,setDialog]=useState<Dialog|null>(null),[input,setInput]=useState(''),[error,setError]=useState(''),[search,setSearch]=useState(''),[channelSearch,setChannelSearch]=useState(false);
 const drag=useRef<FolderDrag|null>(null),suppressClick=useRef(false);
 useEffect(()=>{setDialog(null);setSearch('');setChannelSearch(false)},[account,category]);
 const contacts=friends.filter(f=>f.state==='accepted'),incoming=friends.filter(f=>f.state==='pending'&&f.direction==='incoming').length;
 const term=search.trim().toLocaleLowerCase();
 const currentFolders=value[category],order=value[orderFor(category)];
 const matches=(...values:(string|undefined)[])=>values.some(value=>value?.toLocaleLowerCase().includes(term));
 const rows=category==='friends'?contacts.filter(friend=>matches(friend.name,friend.uid,friend.code)).map(friend=>({key:friend.key,name:friend.name,friend})):
  channels.filter(channel=>matches(channel.name)).map(channel=>({key:channel.key,name:channel.name,channel}));
 const hasFolder=(id:string)=>currentFolders.some(folder=>folder.id===id);
 const boxOf=(key:string)=>hasFolder(order[key])?order[key]:'';
 const checkingFriends=!!account&&!props.friendReady;
 const friendMessage=props.friendError?t('好友服务连接超时'):props.friendManaged?t('当前好友服务未连接'):t('当前好友服务未连接，请配置好友服务码');
 const friendAction=props.friendManaged?t('查看好友连接状态'):t(props.friendError?'重新配置':'配置好友服务码');
 function open(d:Dialog){setError('');setInput(d.kind==='rename'?d.name:d.kind==='move'?boxOf(d.key!):'');setDialog(d)}
 function move(group:Category,key:string,id:string){
  if(boxOf(key)===id)return;
  change(v=>{const prop=orderFor(group),order={...v[prop]};if(id)order[key]=id;else delete order[key];return{...v,[prop]:order}});
 }
 function startFolderDrag(event:PointerEvent<HTMLDivElement>){
  suppressClick.current=false;
  drag.current=null;
  const target=event.target as HTMLElement;
  const row=target.closest<HTMLElement>('[data-directory-key]');
  if(event.button!==0||!event.isPrimary||!currentFolders.length||!row||target.closest('.workspace-row-menu'))return;
  drag.current={key:row.dataset.directoryKey!,pointer:event.pointerId,x:event.clientX,y:event.clientY,row,folder:null,moving:false};
 }
 function folderUnder(event:PointerEvent<HTMLDivElement>){
  const target=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-directory-folder]');
  return target&&event.currentTarget.contains(target)?target:null;
 }
 function trackFolderDrag(event:PointerEvent<HTMLDivElement>){
  const current=drag.current;
  if(!current||event.pointerId!==current.pointer)return;
  if(!(event.buttons&1)){endFolderDrag(event,false);return;}
  if(!current.moving){
   if(Math.hypot(event.clientX-current.x,event.clientY-current.y)<7)return;
   event.currentTarget.setPointerCapture(event.pointerId);
   current.moving=true;
   current.row.classList.add('folder-drag-source');
  }
  const folder=folderUnder(event);
  if(folder===current.folder)return;
  current.folder?.classList.remove('folder-drag-target');
  current.folder=folder;
  folder?.classList.add('folder-drag-target');
 }
 function endFolderDrag(event:PointerEvent<HTMLDivElement>,drop:boolean){
  const current=drag.current;
  if(!current||event.pointerId!==current.pointer)return;
  drag.current=null;
  if(!current.moving)return;
  suppressClick.current=true;
  current.row.classList.remove('folder-drag-source');
  current.folder?.classList.remove('folder-drag-target');
  if(!drop)return;
  const folder=folderUnder(event)?.dataset.directoryFolder;
  if(folder!==undefined&&(!folder||hasFolder(folder)))move(category,current.key,folder);
 }
 function submit(){
  if(!dialog)return;
  const group=dialog.category,name=input.trim(),list=value[group];
  if(dialog.kind==='new'||dialog.kind==='rename'){
   if(!name||name.length>32){setError(t('名称需为 1–32 个字符'));return}
   if(list.some(folder=>folder.id!==dialog.id&&folder.name.toLocaleLowerCase()===name.toLocaleLowerCase())){setError(t('已有同名分类'));return}
   if(dialog.kind==='new'&&list.length>=80){setError(t('分类数量已达上限'));return}
   change(v=>({...v,[group]:dialog.kind==='new'?[...v[group],{id:crypto.randomUUID(),name}]:v[group].map(f=>f.id===dialog.id?{...f,name}:f)}));
  }else if(dialog.kind==='delete'){
   change(v=>{const prop=orderFor(group);return {...v,[group]:v[group].filter(f=>f.id!==dialog.id),[prop]:Object.fromEntries(Object.entries(v[prop]).filter(([,id])=>id!==dialog.id))}});
  }else move(group,dialog.key!,input);
  setDialog(null);
 }
 const folderLabel=category==='friends'?'好友分组':'频道文件夹';
 const newFolder=()=>open({kind:'new',category,name:''});
 const globalActions:MenuItem[]=category==='friends'?[
  {label:t('添加好友'),icon:<UserPlus size={16}/>,action:props.onFriendSettings},
  {label:t('新建好友分组'),icon:<FolderClosed size={16}/>,action:newFolder}
 ]:[
  {label:t('新增频道'),icon:<Plus size={16}/>,action:props.onCreate},
  {label:t('加入频道'),icon:<Link size={16}/>,action:props.onJoin},
  {label:t('新建频道文件夹'),icon:<FolderClosed size={16}/>,action:newFolder,separator:true},
  ...[false,true].map(collapse=>({label:t(collapse?'折叠所有文件夹':'展开所有文件夹'),disabled:!currentFolders.length,action:()=>change(v=>({...v,collapsed:{...v.collapsed,...Object.fromEntries(['',...v.channels.map(f=>f.id)].map(id=>['channels:'+id,collapse]))}}))})),
 ];
 function rowActions(row:(typeof rows)[number]):MenuItem[]{
  if('friend' in row){
   const friend=row.friend;
   return [
    {label:t('打开好友聊天'),icon:<MessageCircle size={16}/>,disabled:!props.chatEnabled,action:()=>props.onChat(friend)},
    {label:t('发起 P2P 语音'),icon:<Phone size={16}/>,disabled:!props.callEnabled||props.callBusy||!friend.online,action:()=>props.onCall(friend)},
    {label:t('加入好友房间'),disabled:!friend.online||!friend.room||props.friendError,action:()=>props.onVisit(friend)},
    {label:t('移动到好友分组'),icon:<FolderOpen size={16}/>,action:()=>open({kind:'move',category,key:row.key,name:row.name}),separator:true},
    {label:t('复制用户名'),action:()=>copyText(friend.name)},
    {label:t('删除好友'),danger:true,separator:true,action:()=>requestRemoveFriend(friend)},
   ];
  }
  const channel=row.channel,muted=value.muted[channel.key];
  return [
   {label:t('打开频道'),icon:<Hash size={16}/>,disabled:channel.disabled||channel.loading,action:channel.onOpen},
   ...channel.actions,
   {label:t(muted?'关闭消息免打扰':'消息免打扰'),icon:<BellOff size={16}/>,action:()=>mute(channel.key),separator:true},
   {label:t('移入频道文件夹'),icon:<FolderOpen size={16}/>,action:()=>open({kind:'move',category,key:row.key,name:row.name})},
   ...globalActions.slice(0,1),
  ];
 }
 function renderRow(row:(typeof rows)[number]){
  const friend='friend' in row?row.friend:null,channel='channel' in row?row.channel:null;
  const items=rowActions(row),active=friend?chatKey===friend.key:!!channel?.selected,muted=!!(channel&&value.muted[channel.key]);
  return <div className={'workspace-row'+(active?' active':'')} key={row.key} data-directory-key={row.key} onDragStart={e=>e.preventDefault()} onContextMenu={e=>openContextMenu(e,items,row.name)}>
   <button className="workspace-row-main" data-friend-chat-trigger={friend?true:undefined} aria-current={active?'page':undefined} disabled={friend?!props.chatEnabled:channel?.disabled||channel?.loading} onClick={()=>friend?props.onChat(friend):channel?.onOpen()}>
    {friend?<FriendGlyph friend={friend} unavailable={props.friendError}/>:<span className={'workspace-channel-avatar'+(active?' current':'')}>{channel?.loading?<LoadingRing size={17}/>:channel?.avatar?<img src={channel.avatar} alt=""/>:channel?.saved?<Bookmark size={17}/>:<Hash size={17}/>}</span>}
    <span className="workspace-row-copy">
     <span className="workspace-channel-name"><strong title={row.name}>{row.name}</strong>
      {channel&&typeof channel.online==='number'&&typeof channel.memberCount==='number'&&<span className="workspace-channel-count" title={t('在线 {0} 人 · 已加入 {1} 人',channel.online,channel.memberCount)}>
       <Users size={11} aria-hidden="true"/><span aria-hidden="true">{channel.online}/{channel.memberCount}</span><span className="sr-only">{t('在线 {0} 人 · 已加入 {1} 人',channel.online,channel.memberCount)}</span>
      </span>}
     </span>
     {friend?<small>{friendPresenceLabel(friend,props.friendError)}</small>:channel&&<span className="workspace-channel-meta">
      <ChannelStatus channel={channel}/>
      {channel.membership&&<span className={'workspace-channel-membership '+channel.membership} title={t(channel.membership==='owner'?'我创建的':'我加入的')}>
       {channel.membership==='owner'?<Crown size={11} aria-hidden="true"/>:<Link size={10} aria-hidden="true"/>}
       <span>{t(channel.membership==='owner'?'自建':'已加入')}</span>
      </span>}
     </span>}
    </span>
    {muted?<BellOff size={14} className="workspace-muted" aria-label={t('消息免打扰')}/>:<Unread count={friend?.unread??channel?.unread}/>}
   </button>
   {friend&&<button className="workspace-row-menu" aria-label={t('呼叫 {0}',row.name)} title={t('发起 P2P 语音')} disabled={!friend.online||!props.callEnabled||props.callBusy} onClick={()=>props.onCall(friend)}><Phone size={15}/></button>}
   <button className="workspace-row-menu" aria-label={t('更多操作 · {0}',row.name)} aria-haspopup="menu" onClick={e=>buttonMenu(e,items,row.name)}><MoreHorizontal size={17}/></button>
  </div>;
 }
 function renderFolder(folder:Folder){
  const members=rows.filter(row=>boxOf(row.key)===folder.id),key=category+':'+folder.id;
  const showHeading=!!folder.id||!!currentFolders.length;
  if(term&&!members.length)return null;
  if(!showHeading&&!members.length)return null;
  const folded=!!value.collapsed[key]&&!term;
  const unread=members.reduce((n,row)=>n+('friend' in row?row.friend.unread||0:value.muted[row.key]?0:row.channel.unread||0),0);
  const actions:MenuItem[]=[...(folder.id?[
   {label:t('重命名'),action:()=>open({kind:'rename',category,id:folder.id,name:folder.name})},
   {label:t('删除分类'),danger:true,action:()=>open({kind:'delete',category,id:folder.id,name:folder.name})},
  ]:[]),...globalActions];
  return <section className="workspace-folder" key={key} data-directory-folder={folder.id} onContextMenu={e=>openContextMenu(e,actions,folder.name)}>
   {showHeading&&<div className="workspace-folder-head"><button aria-expanded={!folded} onClick={()=>change(v=>({...v,collapsed:{...v.collapsed,[key]:!folded}}))}>{folded?<ChevronRight size={15}/>:<ChevronDown size={15}/>} {folder.id&&<FolderClosed size={14}/>} <strong>{folder.name}</strong><small>{category==='friends'?members.filter(row=>'friend' in row&&row.friend.online).length+'/':''}{members.length}</small>{folded&&<Unread count={unread}/>}</button><button className="workspace-row-menu" aria-label={t('更多操作 · {0}',folder.name)} aria-haspopup="menu" onClick={e=>buttonMenu(e,actions,folder.name)}><MoreHorizontal size={15}/></button></div>}
   {(!showHeading||!folded)&&members.map(renderRow)}
  </section>;
 }
 return <>
  <div className={'workspace-directory workspace-directory-'+category} data-channel-area={category==='channels'?true:undefined} onContextMenu={e=>{if(!(e.target as HTMLElement).closest('input,textarea'))openContextMenu(e,globalActions,t(folderLabel))}}>
   <header className="workspace-side-head"><div><strong>{t(category==='friends'?'好友列表':'频道')}</strong></div>
    {category==='channels'&&!props.alwaysSearch&&channels.length>0&&<button className="icon-btn" aria-label={t('搜索频道')} aria-expanded={channelSearch} title={t('搜索频道')} onClick={()=>{setChannelSearch(!channelSearch);if(channelSearch)setSearch('')}}><Search size={15}/></button>}
    <button className="icon-btn" aria-label={t(category==='friends'?'新建好友分组':'新建频道文件夹')} title={t(category==='friends'?'新建好友分组':'新建频道文件夹')} disabled={!account} onClick={newFolder}><FolderOpen size={16}/></button>
    <button className="icon-btn" aria-label={t(category==='friends'?'添加好友':'新增频道')} title={t(category==='friends'?'添加好友':'新增频道')} onClick={category==='friends'?props.onFriendSettings:props.onAddChannel||props.onCreate}>{category==='friends'?<UserPlus size={17}/>:<Plus size={18}/>}</button>
   </header>
   {category==='friends'&&(props.linked&&!props.friendError?
    <button className="workspace-service-line" onClick={props.onFriendSettings}><i/><span>{t('好友服务已准备就绪')}</span><Settings size={14}/></button>:
    checkingFriends?<div className="workspace-service-line" role="status"><LoadingRing size={13}/><span>{t('正在检查好友服务…')}</span></div>:
    <div className="workspace-friend-notice" role="status">
     <AlertCircle size={17}/><div><strong>{friendMessage}</strong><p>{t('频道功能仍可正常使用。')}</p><button type="button" onClick={props.onFriendSettings}><Settings size={13}/>{friendAction}</button></div>
    </div>)}
   {(category==='friends'||props.alwaysSearch||channelSearch)&&<label className="workspace-search"><Search size={15}/><input value={search} autoFocus={category==='channels'&&!props.alwaysSearch} onChange={e=>setSearch(e.target.value)} placeholder={t(category==='friends'?'搜索好友':'搜索频道')} aria-label={t(category==='friends'?'搜索好友':'搜索频道')}/></label>}
   <div className="workspace-directories" onPointerDown={startFolderDrag} onPointerMove={trackFolderDrag} onPointerUp={e=>endFolderDrag(e,true)} onPointerCancel={e=>endFolderDrag(e,false)} onLostPointerCapture={e=>{if(e.target===e.currentTarget)endFolderDrag(e,false)}} onClickCapture={e=>{if(e.detail&&suppressClick.current){e.preventDefault();e.stopPropagation();suppressClick.current=false}}}>{[...currentFolders,{id:'',name:t(category==='friends'?'未分组':'未归入文件夹')}].map(renderFolder)}
   {!rows.length&&<p className="workspace-list-empty">{t(term?'没有匹配的结果':category==='friends'?'添加好友后，可以在这里开始聊天。':'创建频道，或用邀请码加入朋友的频道。')}</p>}</div>
   {category==='channels'&&<div className="workspace-side-tools" data-tour-rooms><button onClick={props.onJoin}><Link size={15}/>{t('加入频道')}</button><button aria-label={t('刷新频道列表')} disabled={props.refreshing} onClick={props.onRefresh}>{props.refreshing?<LoadingRing size={15}/>:<RefreshCw size={15}/>}</button></div>}
   {category==='friends'&&incoming>0&&<button className="workspace-service-line" onClick={props.onFriendSettings}><UserPlus size={16}/><span>{t('收到的好友申请')}</span><Unread count={incoming}/></button>}
  </div>
  {dialog&&<div className="workspace-dialog-backdrop" onContextMenu={e=>e.stopPropagation()} onMouseDown={e=>{if(e.target===e.currentTarget)setDialog(null)}}><form className="workspace-dialog" role="dialog" aria-modal="true" aria-label={t(folderLabel)} onSubmit={e=>{e.preventDefault();submit()}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setDialog(null)}}}>
   <div className="workspace-dialog-header"><FolderOpen size={21}/><h2>{t(dialog.kind==='new'?(dialog.category==='friends'?'新建好友分组':'新建频道文件夹'):dialog.kind==='rename'?'重命名':dialog.kind==='move'?'移动到分类':'删除分类')}</h2><button type="button" className="icon-btn" aria-label={t('关闭')} onClick={()=>setDialog(null)}><X size={18}/></button></div>
   {dialog.kind==='delete'?<p>{t('删除「{0}」后，里面的项目将移回未分组。',dialog.name)}</p>:dialog.kind==='move'?<label>{dialog.name}<select value={input} onChange={e=>setInput(e.target.value)} aria-label={t('移动到分类')} autoFocus><option value="">{t('未分组')}</option>{currentFolders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>:<label>{t('分类名称')}<input required maxLength={32} autoFocus value={input} onChange={e=>setInput(e.target.value)}/></label>}
   {error&&<p role="alert">{error}</p>}<footer><button className="button outline small" type="button" onClick={()=>setDialog(null)}>{t('取消')}</button><button className={'button small'+(dialog.kind==='delete'?' danger-button':'')} type="submit">{t(dialog.kind==='delete'?'删除':'确认')}</button></footer>
  </form></div>}
 </>;
}
