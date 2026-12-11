'use client';
import {useEffect,useState} from 'react';
import {ArrowLeft} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {tr as t} from '../../lib/language.mjs';

export function validServiceConsole(value:any){
 try{
  if(!value||typeof value.url!=='string'||!/^\w{64}$/.test(value.ticket))return false;
  const url=new URL(value.url,window.location.href);
  return url.pathname==='/service-console/'+value.ticket+'/'&&/^#[a-f0-9]{64}$/.test(url.hash)&&
   (url.origin===window.location.origin||url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!!url.port);
 }catch{return false}
}
export function validPluginConsole(value:any){
 try{
  if(!value||typeof value.url!=='string'||!/^[a-f0-9]{64}$/.test(value.ticket))return false;
  const url=new URL(value.url,window.location.href);
  return url.origin===window.location.origin&&url.pathname==='/plugin-window'&&url.search==='?window='+value.ticket&&url.hash==='#'+value.ticket;
 }catch{return false}
}

export function ServiceConsole({value,target,plugin=false,onBack}:{value:any,target:any,plugin?:boolean,onBack:()=>void}){
 const [loading,setLoading]=useState(true);
 useEffect(()=>()=>{void (window.tongpin as any).robotsPanel({...target,action:plugin?'close-plugin-console':'close-console',ticket:value.ticket}).catch(()=>{})},[value.ticket,plugin]);
 return <section className="robot-embedded-console">
  <header><button className="text-button" onClick={onBack}><ArrowLeft size={16}/>{t('返回机器人库')}</button><h2 id="modal-title">{value.title||t('私密控制台')}</h2></header>
  <div className="robot-console-surface">
   {loading&&<div className="robot-console-loading" role="status"><LoadingRing size={22}/>{t(plugin?'正在打开私密控制台…':'正在打开音乐控制台…')}</div>}
   <iframe className="robot-service-frame" title={t('机器人私密控制台')} src={value.url} onLoad={()=>setLoading(false)}
    sandbox={plugin?'allow-scripts allow-same-origin':'allow-scripts allow-forms allow-same-origin allow-downloads'} referrerPolicy="no-referrer"
    allow="camera 'none'; microphone 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'"/>
  </div>
 </section>;
}
