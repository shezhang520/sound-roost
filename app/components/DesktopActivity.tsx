'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {Activity,Check,ChevronDown,Monitor,Play,Power} from 'lucide-react';
import {tr as t,getLanguage} from '../../lib/language.mjs';
import {desktopCommand,onDesktopMessage} from './DesktopTitleBar';
import {presenceLabels,type PresenceStatus} from './FriendPresence';

type App={id:string,name:string,icon?:string};
type Current=App&{mode:'auto'|'manual',apps:App[]};
type Preferences={enabled:boolean,status:PresenceStatus};
type ActivityRPC=(options?:Partial<Preferences>&{name?:string})=>Promise<Preferences>;
const empty:Current={id:'',name:'',mode:'auto',apps:[]};
const choices:PresenceStatus[]=['online','busy','away','playing'];
const rpc=()=>(window.tongpin as any)?.desktopActivity as ActivityRPC|undefined;
const localIcon=(value:unknown)=>typeof value==='string'&&value.length<=11000&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:undefined;
function appEntry(value:any):App {
 return {id:typeof value?.id==='string'&&/^\d{1,10}$/.test(value.id)?value.id:'',
  name:typeof value?.name==='string'?value.name.slice(0,64):'',icon:localIcon(value?.icon)};
}

export function useDesktopActivity(available:boolean){
 const [preferences,setPreferences]=useState<Preferences|null>(null),[data,setData]=useState<Current>(empty);
 const [failed,setFailed]=useState(false);
 const tracking=useRef(false),lastName=useRef(''),revision=useRef(0);
 const sync=useRef<()=>void>(()=>{});
 const apply=useCallback((value:Preferences)=>{
  const status=choices.includes(value.status)?value.status:'playing';
  tracking.current=value.enabled&&status==='playing';
  setPreferences({enabled:value.enabled,status});
  setFailed(false);
  if(!tracking.current){
   lastName.current='';
   setData(empty);
  }
  desktopCommand(tracking.current?'activity-on':'activity-off');
 },[]);
 useEffect(()=>{
  if(!available)return;
  const off=onDesktopMessage('tongpin-activity',value=>{
   if(!tracking.current)return;
   const active=appEntry(value);
   const apps=Array.isArray(value.apps)?(value.apps as unknown[]).slice(0,80).map(appEntry).filter(app=>app.id&&app.name):null;
   setData(previous=>({...active,mode:value.mode==='manual'?'manual':'auto',apps:apps||previous.apps}));
   if(active.name===lastName.current)return;
   lastName.current=active.name;
   void rpc()?.({name:active.name}).catch(()=>{if(lastName.current===active.name)lastName.current=''});
  });
  const refresh=()=>{
   const send=rpc();if(!send)return;
   const request=++revision.current;
   setFailed(false);
   void send({}).then(value=>{if(request===revision.current)apply(value)})
    .catch(()=>{if(request===revision.current)setFailed(true)});
  };
  sync.current=refresh;
  refresh();
  window.addEventListener('tongpin-desktop-bridge-ready',refresh);
  return()=>{revision.current++;tracking.current=false;sync.current=()=>{};off();window.removeEventListener('tongpin-desktop-bridge-ready',refresh)};
 },[available,apply]);
 async function update(options:Partial<Preferences>){
  const send=rpc();if(!send)throw Error(t('无法读取应用状态'));
  const request=++revision.current;
  const result=await send(options);
  if(request===revision.current)apply(result);
 }
 return {enabled:preferences?.enabled??null,status:preferences?.status||'playing',data,
  change:(enabled:boolean)=>update({enabled}),chooseStatus:(status:PresenceStatus)=>update(status==='playing'?{status,enabled:true}:{status}),
  failed,retry:useCallback(()=>sync.current(),[])};
}
type Model=ReturnType<typeof useDesktopActivity>;
export function ActivitySetting({model,onError}:{model:Model,onError:(message:string)=>void}){
 const [busy,setBusy]=useState(false);
 return <label className="desktop-activity-setting">
  <span className="desktop-skin-preview"><Activity size={20}/></span><span><strong>{t('显示正在玩的应用')}</strong>
  <small>{t('好友可以看到应用名称。可在左下角选择要显示的应用。')}</small></span>
  <input type="checkbox" role="switch" aria-label={t('显示正在玩的应用')} checked={model.enabled===true} disabled={busy||model.enabled===null}
   onChange={event=>{setBusy(true);void model.change(event.target.checked).catch(error=>onError((error as Error).message)).finally(()=>setBusy(false))}}/>
 </label>;
}
function AppIcon({icon,size=17}:{icon?:string,size?:number}){
 return icon?<img className="desktop-activity-app-icon" src={icon} width={size} height={size} alt="" draggable={false}/>:<Monitor size={size}/>;
}
export function ActivitySelector({model,onError}:{model:Model,onError:(message:string)=>void}){
 const [open,setOpen]=useState(false),[states,setStates]=useState(false),[busy,setBusy]=useState(false),[listing,setListing]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 const data=model.data;
 const close=()=>{setOpen(false);setStates(false)};
 const refreshApps=()=>{setListing(true);desktopCommand('activity-list')};
 useEffect(()=>{setListing(false)},[data.apps]);
 useEffect(()=>{
  if(!listing)return;
  const timer=window.setTimeout(()=>setListing(false),2200);
  return()=>window.clearTimeout(timer);
 },[listing]);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))close()};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')close()};
  window.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape);
  return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape)};
 },[open]);
 const {name,id,icon,mode,apps}=data;
 const playing=model.status==='playing'&&model.enabled===true;
 const label=playing?(name?t('正在玩 {0}',name):t('正在玩')):t(presenceLabels[model.status==='playing'?'online':model.status]);
 const choose=(id?:string)=>{desktopCommand(id?'activity-select':'activity-auto',id?{id}:{});close()};
 const chooseStatus=async(status:PresenceStatus)=>{
  setBusy(true);
  try{
   if(status!==model.status||status==='playing'&&!playing)await model.chooseStatus(status);
   setStates(false);
   if(status==='playing')refreshApps();else close();
  }catch(error){onError((error as Error).message)}
  finally{setBusy(false)}
 };
 return <div ref={root} className="desktop-activity-select">
  <button type="button" className="desktop-activity-trigger" aria-expanded={open} aria-label={t('在线状态')} title={label}
   onClick={()=>{if(open){close();return}setOpen(true);if(playing)refreshApps();else setStates(true)}}>
   {playing?icon?<AppIcon icon={icon} size={13}/>:<Play size={11}/>:<i className="presence-dot" data-presence={model.status}/>}
   <span>{label}</span><ChevronDown size={12}/>
  </button>
  {open&&<section className="desktop-activity-menu" aria-label={t('在线状态')}>
   {model.failed?<><p role="status">{t('无法读取应用状态')}</p><button type="button" onClick={model.retry}>{t('重试')}</button></>:
    model.enabled===null?<p role="status">{t('正在读取应用状态…')}</p>:<>
    <button type="button" className="desktop-activity-disclosure" aria-expanded={states} onClick={()=>setStates(!states)}>
     <i className="presence-dot" data-presence={model.status}/><span>{t('在线状态')}</span><ChevronDown size={14}/>
    </button>
    {states&&<div className="desktop-activity-states" role="group" aria-label={t('选择状态')}>
     {choices.map(status=>{
      const current=status===model.status&&(status!=='playing'||playing);
      return <button type="button" key={status} disabled={busy} aria-pressed={current} onClick={()=>void chooseStatus(status)}>
       {status==='playing'?<Play size={14}/>:<i className="presence-dot" data-presence={status}/>}
       <span>{t(presenceLabels[status])}</span>{current&&<Check size={15}/>}
      </button>;
     })}
    </div>}
    {playing&&<>
     <h3>{t('选择正在玩的应用')}</h3>
     <button type="button" aria-pressed={mode==='auto'} onClick={()=>choose()}><Activity size={17}/><span>{t('自动识别')}</span>{mode==='auto'&&<Check size={15}/>}</button>
     <div className="desktop-activity-apps">
      {apps.slice().sort((a,b)=>a.name.localeCompare(b.name,getLanguage())).map(app=>{
       const current=mode==='manual'&&id===app.id;
       return <button type="button" key={app.id} aria-pressed={current} onClick={()=>choose(app.id)}><AppIcon icon={app.icon}/><span title={app.name}>{app.name}</span>{current&&<Check size={15}/>}</button>;
      })}
      {!apps.length&&<p role="status">{t(listing?'正在读取应用列表…':'暂无可选的应用')}</p>}
     </div>
    </>}
    {!model.enabled&&model.status==='playing'&&!states&&
     <button type="button" disabled={busy} onClick={()=>void chooseStatus('playing')}><Power size={15}/><span>{t('开启应用状态')}</span></button>}
   </>}
  </section>}
 </div>;
}
