'use client';

import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Download,FolderOpen,RotateCcw} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import type {ChannelFile} from '../../lib/client-files';
import {isVideoAttachment} from '../../lib/attachment-preview';
import {onDesktopMessage} from './DesktopTitleBar';

import {attachmentDesktop} from '../../lib/attachment-bridge';
export {attachmentDesktop} from '../../lib/attachment-bridge';

const sourceListeners=new Map<string,Set<(exists:boolean)=>void>>();
let stopSourceMessages:(()=>void)|undefined;
function subscribeToSource(id:string,update:(exists:boolean)=>void){
 if(!window.__tongpinChrome)return;
 if(!stopSourceMessages)stopSourceMessages=onDesktopMessage('tongpin-attachment-source',({id,exists})=>{
  for(const listener of sourceListeners.get(id)||[])listener(exists===true);
 });
 let listeners=sourceListeners.get(id);
 if(!listeners){listeners=new Set();sourceListeners.set(id,listeners)}
 listeners.add(update);
 const check=()=>attachmentDesktop('source-status',{id});
 check();
 window.addEventListener('focus',check);
 document.addEventListener('tongpin-app-foreground',check);
 return()=>{
  listeners.delete(update);
  if(!listeners.size)sourceListeners.delete(id);
  if(!sourceListeners.size){stopSourceMessages?.();stopSourceMessages=undefined;}
  window.removeEventListener('focus',check);
  document.removeEventListener('tongpin-app-foreground',check);
 };
}

export function openAttachmentWindow(file:ChannelFile,gallery:ChannelFile[]=[]){
 if(!file.available||file.senderSource&&!file.archived&&isVideoAttachment(file)||!(file.image||isVideoAttachment(file))||!(file.url.startsWith('/api/files/')||file.url.startsWith('/desktop/friends/file?')))return false;
 const available=[...new Map(gallery.filter(row=>row.available&&!(row.senderSource&&!row.archived&&isVideoAttachment(row))&&row.room_id===file.room_id&&row.image===file.image
  &&(row.image||isVideoAttachment(row))).map(row=>[row.id,row])).values()];
 const index=available.findIndex(row=>row.id===file.id);
 const items=index<0?[file]:available.slice(Math.max(0,index-39),index+40);
 return attachmentDesktop('open',{payload:JSON.stringify({selected:file.id,items:items.map(row=>({id:row.id,name:row.name,url:row.url,image:row.image}))})});
}
export function DownloadAttachment({file,children,className,onClick,role}:{file:ChannelFile,children?:ReactNode,className?:string,onClick?:()=>void,role?:string}){
 const [original,setOriginal]=useState(false);
 const requesting=useRef(false);
 useEffect(()=>{
  setOriginal(false);
  if(!file.url.startsWith('/api/files/'))return;
  return subscribeToSource(file.id,setOriginal);
 },[file.id,file.url]);
 if(original)return role?null:<button type="button" className={className||'icon-btn attachment-local-source'}
  aria-label={t('打开文件位置')+' '+file.name} title={t('打开文件位置')}
  onMouseEnter={()=>attachmentDesktop('source-status',{id:file.id})} onClick={()=>{attachmentDesktop('reveal',{id:file.id,own:'yes'});onClick?.()}}>
  <FolderOpen size={17}/>{className&&t('打开文件位置')}
 </button>;
 if(!file.available)return null;
 const label=t('下载原文件');
 return <a role={role} className={className} href={file.url} download={file.name} aria-label={label+' '+file.name} title={label} onClick={async event=>{
  if(!file.senderSource||file.archived){onClick?.();return;}
  event.preventDefault();
  if(requesting.current)return;
  requesting.current=true;
  try{
   const ready=await fetch(file.url,{method:'HEAD',cache:'no-store'});
   if(!ready.ok)throw Error(ready.status===503?'原件在发送者的电脑，请等对方在此频道上线后再试':'原件暂时无法下载，请重试');
   const link=document.createElement('a');link.href=file.url;link.download=file.name;link.click();onClick?.();
  }catch(reason){window.dispatchEvent(new CustomEvent('tongpin-attachment-notice',{detail:(reason as Error).message}));}
  finally{requesting.current=false;}
 }}>{children??<Download size={17}/>}</a>;
}

export function AttachmentDownloadSettings(){
 const [value,setValue]=useState<{path?:string,custom?:boolean,error?:string}>({});
 useEffect(()=>{
  const remove=onDesktopMessage('tongpin-chat-download-settings',setValue);
  attachmentDesktop('settings');
  return remove;
 },[]);
 if(typeof window==='undefined'||!window.__tongpinChrome)return null;
 return <section className="channel-upload-settings" aria-label={t('附件下载位置')}>
  <strong><Download size={17}/>{t('附件下载位置')}</strong>
  <p>{t('每次下载都会弹出另存为，完成后在资源管理器中显示文件。')}</p>
  <code>{value.path||t('正在读取…')}</code>
  <div className="channel-upload-actions">
   <button className="button small outline" onClick={()=>attachmentDesktop('choose-folder')}><FolderOpen size={16}/>{t('选择下载文件夹')}</button>
   {value.custom&&<button className="text-button" onClick={()=>attachmentDesktop('default-folder')}><RotateCcw size={15}/>{t('恢复默认位置')}</button>}
  </div>
  {value.error&&<small role="alert">{t(value.error)}</small>}
 </section>;
}
