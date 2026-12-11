'use client';
import {MicrophoneIcon} from './VoiceActivity';

import {useEffect,useLayoutEffect,useRef,useState,type MouseEvent} from 'react';
import {ArrowRight,ChevronDown,Hash,Headphones,Layers,LockKeyhole,Megaphone,Mic,MicOff,MonitorOff,MonitorUp,MoreHorizontal,Music2,Plus,Search,ShieldCheck,Trash2,UserMinus,Users,Video,VideoOff,Volume2,VolumeX,X} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {openContextMenu,type MenuItem} from './ContextMenu';
import {LoadingRing} from './LoadingRing';
import {Unread} from './SocialWorkspace';
import {TEXT_ONLY_GROUP} from '../../lib/channel-groups.mjs';
import {GroupAccessDialog,type GroupAccess} from './GroupAccessDialog';

export type GroupKind='text'|'announcement';
export type Group={id:string,kind:GroupKind,name:string,customName?:boolean,count:number,online?:number,allowed?:boolean,temporary?:boolean,roles?:number,requestable?:boolean,pending?:number,accessState?:'approved'|'pending'|'denied'|null};
export type GroupTarget=Pick<Group,'id'|'kind'>;
type GroupState={groups:Group[],canManage:boolean,canRenameDefaults?:boolean,access?:GroupAccess};
type GroupEdit={kind:GroupKind,action:'create'|'rename'|'delete',group?:Group};
export type GroupRequest=(data?:any)=>Promise<GroupState>;
const categories=[{kind:'text',label:'聊天房间',Icon:Headphones},{kind:'announcement',label:'公告组',Icon:Megaphone}] as const;
const accessPresets=[
 {label:'公共分组',short:'公共',roles:3,requestable:false,Icon:Users,style:'public'},
 {label:'管理员专用',short:'管理员',roles:1,requestable:false,Icon:ShieldCheck,style:'admins'},
 {label:'需申请的分组',short:'需申请',roles:1,requestable:true,Icon:LockKeyhole,style:'approval'},
] as const;
const accessTag=(group:Group)=>{
 const roles=group.roles??3;
 if(roles===3)return accessPresets[0];
 if(roles===2)return {label:'成员分组',short:'成员',Icon:Users,style:'public'};
 if(group.requestable)return accessPresets[2];
 if(roles===1)return accessPresets[1];
 return {label:'单独授权',short:'仅授权',Icon:LockKeyhole,style:'approval'};
};
const stateEmpty:GroupState={groups:[],canManage:false};
const roomOrder=(group:Group)=>(group.roles??3)===3?0:accessTag(group).style==='admins'?1:2;
const orderedGroups=(groups:Group[],kind:GroupKind)=>groups.filter(group=>group.kind===kind).sort((a,b)=>roomOrder(a)-roomOrder(b));

export function useChannelGroups(room:string,request:GroupRequest){
 const [value,setValue]=useState<{room:string,data:GroupState}>({room:'',data:stateEmpty});
 const [error,setError]=useState('');
 const current=useRef({room,request});current.current={room,request};
 const pending=useRef<Promise<void>|null>(null),generation=useRef(0);
 useEffect(()=>{
  let stopped=false,queued=false,timer:ReturnType<typeof setTimeout>;
  pending.current=null;setError('');generation.current++;
  if(!room)return;
  const update=()=>{
   if(stopped)return;
   if(pending.current){queued=true;return}
   const token=generation.current;
   const job=current.current.request().then(data=>{if(!stopped&&token===generation.current){setValue({room,data});setError('')}}).catch(e=>{if(!stopped&&token===generation.current)setError((e as Error).message)}).finally(()=>{if(pending.current===job){pending.current=null;if(queued){queued=false;update()}}});
   pending.current=job;
  };
  const poll=()=>{if(!document.hidden)update();timer=setTimeout(poll,5500)};
  const read=(event:Event)=>{
   const detail=(event as CustomEvent<{room:string,group:string,groupUnread:number}>).detail;
   if(detail?.room!==room)return;
   generation.current++;
   setValue(previous=>previous.room===room?{room,data:{...previous.data,groups:previous.data.groups.map(group=>group.kind==='text'&&group.id===detail.group?{...group,count:detail.groupUnread}:group)}}:previous);
   update();
  };
  update();timer=setTimeout(poll,5500);
  window.addEventListener('focus',update);window.addEventListener('tongpin-channel-activity',update);window.addEventListener('tongpin-channel-read',read);
  return()=>{stopped=true;clearTimeout(timer);window.removeEventListener('focus',update);window.removeEventListener('tongpin-channel-activity',update);window.removeEventListener('tongpin-channel-read',read)};
 },[room]);
 async function mutate(data:any){
  if(data.action==='access-list')return request(data);
  const before=room,token=++generation.current,result=await request(data);
  if(current.current.room===before&&token===generation.current)setValue({room:before,data:result});
  window.dispatchEvent(new Event('tongpin-channel-activity'));
  return result;
 }
 return {data:value.room===room?value.data:stateEmpty,error,mutate};
}

function menuClick(event:MouseEvent<HTMLButtonElement>,items:MenuItem[],name:string){
 const rect=event.currentTarget.getBoundingClientRect();
 openContextMenu({clientX:rect.right,clientY:rect.bottom,preventDefault:()=>event.preventDefault(),stopPropagation:()=>event.stopPropagation()},items,name);
}
export const groupName=(group:Group)=>group.id||group.customName?group.name:t(group.name);
const dragMemberType='application/x-tongpin-member';
const canMoveInto=(group:Group,member:RosterMember)=>group.kind==='text'&&group.allowed!==false&&!group.temporary&&group.id!==member.voice_group;

export function ChannelRoomStrip({data,onMutate,selection,voice,muted,joining,joiningGroup,expanded,onSelect,onBrowse,dragged,onDropMember}:{data:GroupState,onMutate:GroupRequest,selection:GroupTarget,voice:string,muted:boolean,joining:boolean,joiningGroup?:string|null,expanded:boolean,onSelect:(group:Group)=>void,onBrowse:()=>void,dragged?:RosterMember|null,onDropMember?:(group:Group)=>void}){
 const {groups,canManage}=data;
 const [hovered,setHovered]=useState<string|null>(null);
 const [unfolded,setUnfolded]=useState(false),[firstLine,setFirstLine]=useState(Infinity);
 const [edit,setEdit]=useState<GroupEdit|null>(null);
 const list=useRef<HTMLDivElement>(null);
 const rooms=categories.flatMap(({kind})=>orderedGroups(groups,kind).filter(group=>group.allowed!==false));
 const overflow=firstLine<rooms.length,showing=overflow&&unfolded;
 useLayoutEffect(()=>{
  const node=list.current;if(!node)return;
  const measure=()=>{
   const chips=Array.from(node.children) as HTMLElement[];
   const next=chips.findIndex(chip=>chip.offsetTop!==chips[0].offsetTop);
   setFirstLine(next<0?Infinity:next);
   if(next<0)setUnfolded(false);
  };
  measure();const observer=new ResizeObserver(measure);observer.observe(node);for(const chip of node.children)observer.observe(chip);
  return()=>observer.disconnect();
 },[groups,selection.kind,selection.id,voice,muted,overflow]);
 function roomMenu(event:MouseEvent,group?:Group){
  const items:MenuItem[]=group?[{label:t(group.kind==='text'?'进入房间':'打开公告组'),
   icon:group.kind==='text'?<Headphones size={15}/>:<Megaphone size={15}/>,disabled:group.kind==='text'&&joining,action:()=>onSelect(group)}]:[];
  if(canManage){
   items.push(
    {label:t('新建房间'),icon:<Plus size={15}/>,separator:!!group,action:()=>setEdit({kind:'text',action:'create'})},
    {label:t('新建公告组'),icon:<Megaphone size={15}/>,action:()=>setEdit({kind:'announcement',action:'create'})},
   );
   if(group?.id)items.push({label:t(group.kind==='text'?'删除房间':'删除公告组'),icon:<Trash2 size={15}/>,danger:true,separator:true,
    action:()=>setEdit({kind:group.kind,action:'delete',group})});
  }
  if(items.length)openContextMenu(event,items,group?groupName(group):t('频道内房间'));
 }
 return <><div className="workspace-room-strip" aria-label={t('快速切换房间')} onContextMenu={event=>roomMenu(event)}>
  <span className="workspace-room-strip-label">{t('频道内房间')}</span>
  <div id="workspace-room-quick-list" ref={list} className={'workspace-room-strip-list'+(showing?' unfolded':'')}>
   {rooms.map((group,index)=>{
    const active=group.kind===selection.kind&&group.id===selection.id;
    const connected=group.kind==='text'&&group.id===voice;
    const switching=group.kind==='text'&&group.id===joiningGroup;
    const admins=group.kind==='text'&&accessTag(group).style==='admins';
    const Icon=group.kind==='announcement'?Megaphone:admins?ShieldCheck:Headphones;
    const available=!!(dragged&&onDropMember&&!joining&&canMoveInto(group,dragged));
    return <button type="button" key={group.kind+':'+group.id} className={'workspace-room-chip '+group.kind+(admins?' admins':'')+(connected?' connected':'')+(switching?' is-switching':'')+(available?' accepts-member':'')+(available&&hovered===group.id?' member-over':'')}
     aria-busy={switching||undefined}
     aria-current={active?'page':undefined} aria-hidden={!showing&&index>=firstLine||undefined} tabIndex={!showing&&index>=firstLine?-1:undefined} title={admins?groupName(group)+' · '+t('管理员专用'):groupName(group)} disabled={group.kind==='text'&&joining} onClick={()=>onSelect(group)} onContextMenu={event=>roomMenu(event,group)}
     onDragOver={e=>{if(available&&e.dataTransfer.types.includes(dragMemberType)){e.preventDefault();e.dataTransfer.dropEffect='move';setHovered(group.id)}}}
     onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setHovered(null)}}
     onDrop={e=>{if(!available||e.dataTransfer.getData(dragMemberType)!==dragged?.peer)return;e.preventDefault();setHovered(null);onDropMember?.(group)}}>
     <Icon size={15}/><span>{groupName(group)}</span>{admins&&<small className="room-chip-access">{t('管理员')}</small>}{group.kind==='text'&&!!group.online&&<small className="room-chip-count" aria-label={t('房间内 {0} 人',group.online)}>{group.online}</small>}{connected&&<i aria-label={t('语音已连接')}/>} {!muted&&<Unread count={group.count}/>}
    </button>;
   })}
  </div>
  <button type="button" className="workspace-all-rooms" aria-expanded={expanded} aria-controls="workspace-room-directory" onClick={onBrowse}><Layers size={16}/>{t('全部房间')}</button>
  {overflow&&<button type="button" className="workspace-room-overflow" aria-expanded={showing} aria-controls="workspace-room-quick-list" aria-label={t(showing?'收起更多房间':'展开更多房间')} title={t(showing?'收起更多房间':'展开更多房间')} onClick={()=>setUnfolded(value=>!value)} onDragOver={()=>{if(dragged)setUnfolded(true)}}><ChevronDown size={17}/></button>}
 </div>{canManage&&edit&&<ChannelGroupEditor edit={edit} onMutate={onMutate} onClose={()=>setEdit(null)}/>}</>;
}

function ChannelGroupEditor({edit,onMutate,onClose}:{edit:GroupEdit,onMutate:GroupRequest,onClose:()=>void}){
 const {action,group}=edit;
 const [kind,setKind]=useState(edit.kind),[input,setInput]=useState(action==='rename'&&group?groupName(group):'');
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[preset,setPreset]=useState(0);
 async function save(){
  if(busy)return;
  setBusy(true);setNotice('');
  try{
   const {roles,requestable}=accessPresets[preset];
   await onMutate({action,kind,name:input.trim(),id:group?.id,confirmed:action==='delete',...(action==='create'?{roles,requestable}:{})});
   onClose();
  }catch(e){setNotice(t((e as Error).message))}
  finally{setBusy(false)}
 }
 return <div className="workspace-dialog-backdrop" onContextMenu={e=>e.stopPropagation()} onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose()}}><form className="workspace-dialog" role="dialog" aria-modal="true" aria-label={t('频道分组')} onSubmit={e=>{e.preventDefault();void save()}} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.stopPropagation();onClose()}}}>
   <div className="workspace-dialog-header"><Layers size={21}/><h2>{t(action==='create'?'新增分组':action==='rename'?'重命名':'删除分组')}</h2><button type="button" className="icon-btn" disabled={busy} aria-label={t('关闭')} onClick={onClose}><X size={18}/></button></div>
   {action==='delete'?<p>{t('确认删除「{0}」？仅空分组可删除。',group?.name)}</p>:<>
    {action==='create'&&<div className="channel-group-picker" role="group" aria-label={t('分组类型')}>{categories.map(({kind:option,label,Icon})=><button key={option} type="button" aria-pressed={kind===option} className={kind===option?'active':''} onClick={()=>setKind(option)}><Icon size={17}/>{t(label)}</button>)}</div>}
    <label>{t('分组名称')}<input required maxLength={40} autoFocus value={input} onChange={e=>setInput(e.target.value)}/></label>
    {action==='create'&&<div className="channel-group-access-picker"><strong>{t('谁可以进入')}</strong><div className="channel-group-picker" role="group" aria-label={t('谁可以进入')}>{accessPresets.map(({label,Icon},index)=><button key={label} type="button" aria-pressed={index===preset} className={index===preset?'active':''} onClick={()=>setPreset(index)}><Icon size={17}/>{t(label)}</button>)}</div></div>}
   </>}
   {notice&&<p role="alert">{notice}</p>}
   <footer><button className="button outline small" type="button" autoFocus={action==='delete'} disabled={busy} onClick={onClose}>{t('取消')}</button><button className={'button small'+(action==='delete'?' danger-button':'')} disabled={busy}>{busy&&<LoadingRing size={14}/>} {t(action==='delete'?'删除':'保存')}</button></footer>
  </form></div>;
}

export function ChannelGroupPanel({name,data,error,onMutate,onSelect,selection,voice,joining,muted=false,wide=false,embedded=false}:{name:string,data:GroupState,error?:string,onMutate:GroupRequest,onSelect?:(group:Group)=>void,selection?:GroupTarget,voice?:string,joining?:boolean,muted?:boolean,wide?:boolean,embedded?:boolean}){
 const [edit,setEdit]=useState<GroupEdit|null>(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [access,setAccess]=useState<Group|null>(null),[applyGroup,setApplyGroup]=useState<string|null>(null);
 const currentApplication=applyGroup?data.groups.find(group=>group.id===applyGroup):undefined;
 const [collapsed,setCollapsed]=useState<Partial<Record<GroupKind,boolean>>>({});
 useEffect(()=>{if(applyGroup&&!currentApplication)setApplyGroup(null)},[applyGroup,currentApplication]);
 const add=(kind:GroupKind):MenuItem=>({label:t('新增{0}',t(categories.find(c=>c.kind===kind)!.label)),icon:<Plus size={15}/>,action:()=>setEdit({kind,action:'create'})});
 return <section className={'channel-group-panel'+(wide?' is-wide':'')} aria-label={t('频道分组')}>
  {!embedded&&<header className="channel-group-title"><Layers size={18}/><div><small>{t('频道内房间')}</small><strong>{name}</strong></div>{data.canManage&&<button className="icon-btn" aria-label={t('新增分组')} title={t('新增分组')} aria-haspopup="menu" onClick={e=>menuClick(e,categories.map(c=>add(c.kind)),t('新增分组'))}><Plus size={18}/></button>}</header>}
  {error&&<p className="workspace-list-empty" role="status">{t(error)}</p>}
  <div className="channel-group-categories">{categories.map(({kind,label,Icon})=><section key={kind} className={'channel-group-category group-kind-'+kind} onContextMenu={e=>{if(data.canManage)openContextMenu(e,[add(kind)],t(label))}}>
   <div className="channel-group-category-head"><button aria-expanded={!collapsed[kind]} onClick={()=>setCollapsed(v=>({...v,[kind]:!v[kind]}))}><ChevronDown size={14} className={collapsed[kind]?'folded':''}/>{t(label)}</button>{data.canManage&&<button className="icon-btn" title={t('新增{0}',t(label))} aria-label={t('新增{0}',t(label))} onClick={()=>setEdit({kind,action:'create'})}><Plus size={15}/></button>}</div>
   {!collapsed[kind]&&orderedGroups(data.groups,kind).map(group=>{
    const active=selection?.kind===kind&&selection.id===group.id,inVoice=kind==='text'&&voice===group.id,locked=group.allowed===false;
    const {Icon:AccessIcon,...tag}=accessTag(group);
    const open=()=>{if(locked){setNotice('');if(group.requestable)setApplyGroup(group.id);else if(data.canManage)setAccess(group)}else onSelect?.(group)};
    const canRename=!!group.id||!!data.canRenameDefaults;
    const actions:MenuItem[]=[...(onSelect&&(!locked||group.requestable)?[{label:t(locked?'申请进入':kind==='text'?'进入房间':'打开公告组'),disabled:kind==='text'&&joining,action:open}]:[]),...(data.canManage?[
     {label:t(canRename?'重命名':'默认房间改名需升级频道主机'),disabled:!canRename,action:()=>setEdit({kind,action:'rename',group})},
     ...(group.id?[{label:t('分组权限'),icon:<LockKeyhole size={15}/>,action:()=>setAccess(group)},{label:t('删除分组'),danger:true,action:()=>setEdit({kind,action:'delete',group})}]:[]),
     {...add(kind),separator:true},
    ]:[])];
    return <div key={group.id||kind} className={'channel-group-row'+(active?' active':'')+(inVoice?' in-voice':'')} onContextMenu={e=>{if(actions.length)openContextMenu(e,actions,groupName(group))}}>
     <button className="channel-group-open" aria-current={active?'page':undefined} disabled={kind==='text'&&joining} title={locked?t(group.accessState==='pending'?'等待审批':group.requestable?'权限不足，请申请进入这个分组':'你没有访问这个分组的权限'):groupName(group)} onClick={open}>
      <Icon size={16}/><span>{groupName(group)}</span>{inVoice&&<i aria-label={t('语音已连接')}/>}
      <small className={'channel-group-access '+tag.style} title={t(tag.label)}><AccessIcon size={11}/>{t(tag.short)}</small>
      {!locked&&kind==='text'&&<small className="channel-group-online" title={t('{0} 人在线',group.online||0)}><Headphones size={11}/>{group.online||0}</small>}
      {!locked&&!muted&&<Unread count={group.count}/>}
     </button>
     {data.canManage&&!!group.pending&&<button className="workspace-approval-count" aria-label={t('{0} 个分组申请',group.pending)} onClick={()=>setAccess(group)}>{group.pending>99?'99+':group.pending}</button>}
     {data.canManage&&actions.length>0&&<button className="workspace-row-menu" aria-label={t('更多操作 · {0}',groupName(group))} aria-haspopup="menu" onClick={e=>menuClick(e,actions,groupName(group))}><MoreHorizontal size={15}/></button>}
    </div>;
   })}
  </section>)}</div>
  {access&&<GroupAccessDialog name={groupName(access)} load={async(action,values)=>{
   const result=await onMutate({action,kind:access.kind,id:access.id,...values});
   if(!result.access)throw Error(t('无法读取分组权限'));
   return result.access;
  }} onClose={()=>setAccess(null)}/>}
  {currentApplication&&<div className="workspace-dialog-backdrop" onContextMenu={e=>e.stopPropagation()} onMouseDown={e=>{if(!busy&&e.target===e.currentTarget)setApplyGroup(null)}}><section className="workspace-dialog" role="dialog" aria-modal="true" aria-label={t('申请进入分组')} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.stopPropagation();setApplyGroup(null)}}}>
   <div className="workspace-dialog-header"><LockKeyhole size={21}/><h2>{t('申请进入分组')}</h2><button className="icon-btn" aria-label={t('关闭')} disabled={busy} onClick={()=>setApplyGroup(null)}><X size={18}/></button></div>
   <strong>{groupName(currentApplication)}</strong><p>{t(currentApplication.allowed?'你已获得进入权限':currentApplication.accessState==='pending'?'申请已提交，等待房主或管理员批准。':'权限不足，请申请进入这个分组')}</p>
   {notice&&<p role="alert">{notice}</p>}<footer><button className="button outline small" disabled={busy} onClick={()=>setApplyGroup(null)}>{t('关闭')}</button>{currentApplication.allowed?<button className="button small" onClick={()=>{setApplyGroup(null);onSelect?.(currentApplication)}}>{t('打开分组')}</button>:currentApplication.requestable&&currentApplication.accessState!=='pending'&&<button className="button small" disabled={busy} onClick={async()=>{
    setBusy(true);setNotice('');try{const result=await onMutate({action:'request-access',kind:currentApplication.kind,id:currentApplication.id});const group=result.groups.find(group=>group.id===currentApplication.id);if(group?.allowed){setApplyGroup(null);onSelect?.(group)}}catch(e){setNotice(t((e as Error).message))}finally{setBusy(false)}
   }}>{busy&&<LoadingRing size={14}/>} {t('提交申请')}</button>}</footer>
  </section></div>}
  {data.canManage&&edit&&<ChannelGroupEditor edit={edit} onMutate={onMutate} onClose={()=>setEdit(null)}/>}
 </section>;
}

const rosterDevices=[
 {kind:'mic',status:'mic',bit:1,label:'麦克风',Icon:Mic,OffIcon:MicOff},
 {kind:'audio',status:'audio',bit:2,label:'房间声音',Icon:Headphones,OffIcon:VolumeX},
 {kind:'camera',status:'camera',bit:4,label:'摄像头',Icon:Video,OffIcon:VideoOff},
 {kind:'screen',status:'sharing',bit:8,label:'屏幕共享',Icon:MonitorUp,OffIcon:MonitorOff},
 {kind:'music',status:'music',bit:16,label:'一起听',Icon:Music2,OffIcon:Music2},
] as const;
export type RosterMember={id:string,name:string,avatar?:string,role:string,online:boolean,identity_key?:string,peer?:string|null,voice_group?:string|null,move_supported?:boolean,media_locks?:number,media?:Record<(typeof rosterDevices)[number]['status'],boolean>};
type RosterData={members:RosterMember[],online:number,total:number,canKick:boolean,canModerate?:boolean,canMove?:boolean,canMoveRobots?:boolean,next:number|null};
type VolumeKind='voice'|'screen';
type RosterActions={
 onRole:(member:RosterMember,role:'admin'|'member')=>Promise<void>;
 onModerate:(member:RosterMember,kind:(typeof rosterDevices)[number]['kind'],locked:boolean)=>Promise<number>;
 volume:(member:RosterMember,kind:VolumeKind)=>number;
 volumeMax:(member:RosterMember,kind:VolumeKind)=>number;
 onVolume:(member:RosterMember,kind:VolumeKind,value:number)=>void;
};
export function ChannelRoster({room,load,self,owner,groups=[],inspect,onInspect,onChatMember,onKick,onError,actions,liveMedia,onClose,wide=false,onMove,onDragMember,dragged}:{room:string,load:(data:{room:string,q:string,offset:number})=>Promise<RosterData>,self:string,owner:boolean,groups?:Group[],inspect?:(peer:string)=>boolean,onInspect?:(peer:string)=>void,onChatMember?:(member:RosterMember)=>void,onKick:(member:RosterMember)=>Promise<void>,onError:(error:string)=>void,actions?:RosterActions,liveMedia?:(peer:string)=>RosterMember['media'],onClose?:()=>void,wide?:boolean,onMove?:(member:RosterMember,group:Group)=>Promise<void>,onDragMember?:(member:RosterMember|null)=>void,dragged?:RosterMember|null}){
 const [query,setQuery]=useState(''),[data,setData]=useState<RosterData|null>(null),[error,setError]=useState(''),[target,setTarget]=useState<RosterMember|null>(null),[detail,setDetail]=useState<{id:string,view:'permissions'|'volume'}|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false);
 const [moveTarget,setMoveTarget]=useState<RosterMember|null>(null);
 const inspectClick=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(inspectClick.current),[room,query]);
 const offset=useRef(0),serial=useRef(0),request=useRef(load);request.current=load;
 async function refresh(more=false,quiet=false){
  if(quiet&&offset.current>0)return;
  const token=++serial.current,next=more?(data?.next||0):0;
  if(!quiet)setLoading(true);
  try{
   const value=await request.current({room,q:query.trim(),offset:next});
   if(token!==serial.current)return;
   offset.current=next;setData(previous=>more&&previous?{...value,members:[...new Map([...previous.members,...value.members].map(m=>[m.id,m])).values()]}:value);setError('');
  }catch(e){if(token===serial.current)setError(t((e as Error).message))}
  finally{if(token===serial.current)setLoading(false)}
 }
 useEffect(()=>{offset.current=0;setTarget(null);setDetail(null);const timer=setTimeout(()=>void refresh(),query?250:0),poll=setInterval(()=>{if(!document.hidden)void refresh(false,true)},6000);return()=>{serial.current++;clearTimeout(timer);clearInterval(poll)}},[room,query]);
 function permissionsFor(member:RosterMember){
  const eligible=!!actions&&member.id!==self&&member.role!=='owner';
  return {canRole:eligible&&owner&&member.role!=='robot',canModerate:eligible&&!!data?.canModerate&&(owner||member.role==='member')};
 }
 const detailed=data?.members.find(member=>member.id===detail?.id);
 const permissions=detailed?permissionsFor(detailed):null;
 const showPermissions=!!(detail?.view==='permissions'&&(permissions?.canRole||permissions?.canModerate));
 const showDetail=showPermissions||!!(detail?.view==='volume'&&detailed?.online);
 useEffect(()=>{if(detail&&!showDetail)setDetail(null)},[detail,showDetail]);
 async function changeMember(id:string,action:()=>Promise<Partial<RosterMember>>){
  if(busy)return;
  setBusy(true);
  try{
   const changed=await action();
   serial.current++;setLoading(false);
   setData(current=>current&&{...current,members:current.members.map(member=>member.id===id?{...member,...changed}:member)});
   await refresh(false,true);
  }
  catch(e){onError((e as Error).message)}
  finally{setBusy(false)}
 }
 function toggleRole(member:RosterMember){
  const role=member.role==='admin'?'member':'admin';
  return changeMember(member.id,async()=>{await actions!.onRole(member,role);return {role}});
 }
 function toggleDevice(member:RosterMember,device:(typeof rosterDevices)[number]){
  const locked=!(Number(member.media_locks||0)&device.bit);
  return changeMember(member.id,async()=>({media_locks:await actions!.onModerate(member,device.kind,locked)}));
 }
 function toggleVolume(id:string){
  setDetail(current=>current?.view==='volume'&&current.id===id?null:{id,view:'volume'});
 }
 async function remove(){
  if(!target||busy)return;
  setBusy(true);
  try{await onKick(target);setTarget(null);await refresh()}
  catch(e){onError((e as Error).message)}
  finally{setBusy(false)}
 }
 function canMove(member:RosterMember){
  return !!(onMove&&data?.canMove&&member.online&&member.peer&&member.id!==self&&member.role!=='owner'&&
   (owner||member.role!=='admin')&&(member.role==='robot'?data.canMoveRobots:member.move_supported));
 }
 async function moveTo(member:RosterMember,group:Group){
  if(busy||!canMove(member)||!canMoveInto(group,member))return;
  setBusy(true);
  try{await onMove!(member,group);setMoveTarget(null);await refresh(false,true)}
  catch(e){onError((e as Error).message)}
  finally{setBusy(false)}
 }
 return <section className={'channel-roster'+(wide?' is-wide':'')} aria-label={t('频道成员')}>
  <header><span><Users size={18}/></span><div><h2>{t('频道成员')}</h2><small>{t('{0} 在线 / 共 {1} 人',data?.online||0,data?.total||0)}</small></div>{onClose&&<button className="icon-btn" aria-label={t('关闭成员列表')} onClick={onClose}><X size={17}/></button>}</header>
  <label className="workspace-search"><Search size={15}/><input aria-label={t('搜索频道成员')} placeholder={t('搜索频道成员')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
  {error&&<p className="workspace-list-empty" role="alert">{error}</p>}
  <div className="channel-roster-list" aria-busy={loading}>{[true,false].map(online=>{
   const members=data?.members.filter(m=>m.online===online)||[];
   if(!members.length)return null;
   return <div key={String(online)}><h3>{t(online?'在线':'离线')} · {query?members.length:online?data!.online:data!.total-data!.online}</h3>{members.map(member=>{
    const canKick=!!data?.canKick&&member.id!==self&&member.role!=='owner'&&(owner||!['admin','robot'].includes(member.role));
    const canChat=!!onChatMember&&member.id!==self&&member.role!=='robot';
    const canInspect=!!(online&&member.peer&&onInspect&&(!inspect||inspect(member.peer)));
    const {canRole,canModerate}=permissionsFor(member);
    const canAdjust=!!actions&&online&&member.id!==self;
    const moveAllowed=canMove(member)&&groups.some(group=>canMoveInto(group,member));
    const volumeOpen=canAdjust&&detail?.view==='volume'&&detail.id===member.id;
    const media=online?member.peer&&liveMedia?.(member.peer)||member.media:undefined;
    const items:MenuItem[]=[
     ...(canChat?[{label:t('私聊或添加好友'),action:()=>onChatMember!(member)}]:[]),
     ...(canInspect?[{label:t('成员设置'),action:()=>onInspect!(member.peer!)}]:[]),
     ...(canRole||canModerate?[{label:t('成员权限'),icon:<ShieldCheck size={16}/>,action:()=>setDetail({id:member.id,view:'permissions'})}]:[]),
     ...(canRole?[{label:t(member.role==='admin'?'取消管理员':'设为管理员'),disabled:busy,action:()=>toggleRole(member)}]:[]),
     ...(canModerate?[{label:t(Number(member.media_locks||0)&1?'解除禁言':'禁言（麦克风）'),icon:<MicOff size={16}/>,disabled:busy,action:()=>toggleDevice(member,rosterDevices[0])}]:[]),
     ...(canAdjust?[{label:t('调节音量'),icon:<Volume2 size={16}/>,action:()=>toggleVolume(member.id)}]:[]),
     ...(moveAllowed?[{label:t('移动到房间'),icon:<ArrowRight size={16}/>,disabled:busy,action:()=>setMoveTarget(member)}]:[]),
     ...(canKick?[{label:t('移出频道'),icon:<UserMinus size={16}/>,danger:true,action:()=>setTarget(member)}]:[]),
    ];
    const group=groups.find(g=>g.kind==='text'&&g.id===member.voice_group);
    const Person=canInspect||canChat?'button':'div';
    const chat=()=>{clearTimeout(inspectClick.current);onChatMember?.(member)};
    const inspectPerson=()=>{if(canInspect)onInspect?.(member.peer!)};

    return <div key={member.id} className={'channel-roster-row'+(online?'':' offline')+(moveAllowed&&onDragMember?' can-move':'')+(dragged?.id===member.id?' is-moving':'')}
     draggable={moveAllowed&&!!onDragMember&&!busy} onDragStart={e=>{if(!moveAllowed||!onDragMember||busy){e.preventDefault();return}e.dataTransfer.effectAllowed='move';e.dataTransfer.setData(dragMemberType,member.peer!);onDragMember(member)}} onDragEnd={()=>onDragMember?.(null)}
     onContextMenu={e=>{if(items.length)openContextMenu(e,items,member.name)}}>
     <Person className="channel-roster-person" onClick={canInspect||canChat?event=>{
      clearTimeout(inspectClick.current);
      if(event.detail===0){if(canChat)chat();else inspectPerson();return;}
      if(canInspect&&canChat){if(event.detail===1)inspectClick.current=setTimeout(inspectPerson,500);}
      else inspectPerson();
     }:undefined} onDoubleClick={canChat?chat:undefined}>
      <span className="roster-avatar">{member.avatar?<img src={member.avatar} alt=""/>:member.name.slice(0,1)}<i/></span>
      <span><strong>{member.name}</strong><small>{group?groupName(group):t(member.voice_group===TEXT_ONLY_GROUP?'正在浏览频道':online?'在线':'离线')}{member.id===self?' · '+t('你'):''}</small></span>
     </Person>
     {member.role!=='member'&&<b className={'workspace-role '+member.role}>{t(member.role==='owner'?'房主':member.role==='admin'?'管理员':'机器人')}</b>}
     {!!items.length&&<button className="workspace-row-menu" aria-label={t('更多操作 · {0}',member.name)} aria-haspopup="menu" onClick={e=>menuClick(e,items,member.name)}><MoreHorizontal size={16}/></button>}
     {(media||canAdjust)&&<div className="roster-media">
      {media&&rosterDevices.map(device=>{
       const {kind,status,bit,label,Icon,OffIcon}=device,locked=!!(Number(member.media_locks||0)&bit);
       const active=media[status]&&!locked,StatusIcon=active?Icon:OffIcon;
       const description=t(locked?'{0}已限制':active?'{0}已开启':'{0}已关闭',t(label));
       const button=canModerate&&(active||locked)&&(member.role!=='robot'||kind==='mic'||kind==='music');
       const style='roster-device'+(active?' active':locked?' locked':'');
       const icon=kind==='mic'?<MicrophoneIcon peer={member.peer} enabled={!!active} size={13}/>:<StatusIcon size={13}/>;
       if(button){
        const action=t(locked?'解除 {0} 的{1}限制':'关闭 {0} 的{1}',member.name,t(label));
        return <button type="button" key={kind} className={style} aria-label={action} title={action} disabled={busy} onClick={()=>void toggleDevice(member,device)}>{icon}</button>;
       }
       return <span key={kind} className={style} title={description} role="img" aria-label={description}>{icon}</span>;
      })}
      {canAdjust&&<button type="button" className="roster-volume-button" aria-label={t('调节音量 · {0}',member.name)} aria-expanded={volumeOpen} aria-controls={volumeOpen?'roster-volume-'+member.id:undefined} title={t('调节音量')} onClick={()=>toggleVolume(member.id)}><Volume2 size={14}/><ChevronDown size={10}/></button>}
     </div>}
     {volumeOpen&&actions&&<div id={'roster-volume-'+member.id} className="roster-inline-volume" role="group" aria-label={t('调节音量 · {0}',member.name)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setDetail(null);e.currentTarget.previousElementSibling?.querySelector<HTMLButtonElement>('.roster-volume-button')?.focus()}}}>
      <small>{t('仅自己听到')}</small>
      {([['voice','说话','说话音量（仅我听到）'],['screen','屏幕','屏幕共享音量']] as const).map(([kind,short,label])=>{
       const percent=Math.round(actions.volume(member,kind)*100);
       return <label key={kind}><span>{t(short)}</span><input aria-label={t(label)} type="range" min={0} max={actions.volumeMax(member,kind)} value={percent} onChange={e=>actions.onVolume(member,kind,Number(e.target.value)/100)}/><output>{percent}%</output></label>;
      })}
     </div>}
    </div>;
   })}</div>;
  })}{!data?.members.length&&!loading&&<p className="workspace-list-empty">{t(query?'没有匹配的结果':'暂无成员')}</p>}
  {loading&&<p className="workspace-list-empty"><LoadingRing size={15}/> {t('正在加载…')}</p>}
  {data?.next!=null&&<button className="text-button" disabled={loading} onClick={()=>void refresh(true)}>{t('加载更多成员')}</button>}</div>
  {moveTarget&&<div className="workspace-dialog-backdrop" onMouseDown={e=>{if(!busy&&e.target===e.currentTarget)setMoveTarget(null)}}>
   <section className="workspace-dialog" role="dialog" aria-modal="true" aria-label={t('移动到房间')} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.stopPropagation();setMoveTarget(null)}}}>
    <div className="workspace-dialog-header"><ArrowRight size={20}/><h2>{t('移动到房间')}</h2><button className="icon-btn" autoFocus disabled={busy} aria-label={t('关闭')} onClick={()=>setMoveTarget(null)}><X size={18}/></button></div>
    <p>{t('为「{0}」选择目的房间',moveTarget.name)}</p>
    <div className="roster-move-options">{groups.filter(group=>canMoveInto(group,moveTarget)).map(group=>{
     const admins=accessTag(group).style==='admins';
     return <button type="button" className={admins?'admins':''} key={group.id} disabled={busy||!canMove(moveTarget)} onClick={()=>void moveTo(moveTarget,group)}>
      {admins?<ShieldCheck size={17}/>:<Headphones size={17}/>}<span>{groupName(group)}</span>{admins&&<small>{t('管理员')}</small>}<ArrowRight size={14}/>
     </button>;
    })}</div>
    {moveTarget.role==='robot'&&<p>{t('机器人会带着当前歌曲和歌单移动。')}</p>}
   </section>
  </div>}
  {showPermissions&&detailed&&actions&&<div className="workspace-dialog-backdrop" onMouseDown={e=>{if(!busy&&e.target===e.currentTarget)setDetail(null)}}>
   <section className="workspace-dialog" role="dialog" aria-modal="true" aria-label={t('成员权限')} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.stopPropagation();setDetail(null)}}}>
    <div className="workspace-dialog-header"><ShieldCheck size={21}/><h2>{t('成员权限')}</h2><button className="icon-btn" autoFocus disabled={busy} aria-label={t('关闭')} onClick={()=>setDetail(null)}><X size={18}/></button></div>
    <p><strong>{detailed.name}</strong> · {t(detailed.online?'在线':'离线')}</p>
     {permissions?.canRole&&<div className="roster-permission"><strong>{t(detailed.role==='admin'?'管理员':'成员')}</strong><button className="button small outline" disabled={busy} onClick={()=>void toggleRole(detailed)}>{t(detailed.role==='admin'?'取消管理员':'设为管理员')}</button></div>}
     {permissions?.canModerate&&<><p>{t('允许后，成员可自行开启设备。')}</p><div className="roster-permissions">{rosterDevices.filter(device=>detailed.role!=='robot'||device.kind==='mic'||device.kind==='music').map(device=>{
      const {kind,bit,label,Icon}=device,allowed=!(Number(detailed.media_locks||0)&bit);
      return <div className="roster-permission" key={kind}><Icon size={17}/><strong>{t(label)}</strong><button type="button" role="switch" aria-label={t(label)} aria-checked={allowed} className={'roster-permission-toggle'+(allowed?' allowed':'')} disabled={busy} onClick={()=>void toggleDevice(detailed,device)}>{t(allowed?'允许':'已限制')}</button></div>;
     })}</div></>}
   </section>
  </div>}
  {target&&<div className="workspace-dialog-backdrop"><section className="workspace-dialog" role="dialog" aria-modal="true" aria-label={t('移出频道')}><div className="workspace-dialog-header"><UserMinus size={21}/><h2>{t('移出频道')}</h2><button className="icon-btn" disabled={busy} aria-label={t('关闭')} onClick={()=>setTarget(null)}><X size={18}/></button></div><p>{t('确定移出「{0}」？对方的成员资格和频道列表入口会被移除。',target.name)}</p><footer><button className="button outline small" disabled={busy} onClick={()=>setTarget(null)}>{t('取消')}</button><button className="button danger-button small" disabled={busy} onClick={()=>void remove()}>{t('确认移出')}</button></footer></section></div>}
 </section>;
}
