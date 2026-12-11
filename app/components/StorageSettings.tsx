'use client';
import {AttachmentDownloadSettings} from './AttachmentDownload';
import {MaintenancePanel} from './MaintenancePanel';
import {tr as lt} from "../../lib/language.mjs";

import {useEffect,useState} from 'react';import {FolderOpen,RotateCcw,Trash2,Users} from 'lucide-react';
type OfflineAccount={id:string;name:string;email:string;avatar?:string;rooms:number;bytes:number;active:boolean};
type OfflineStorageReply={accounts:OfflineAccount[];removed?:boolean;cleanupPending?:boolean};

function ChatHistorySettings({onMessage}:{onMessage:(message:string)=>void}){
 const [days,setDays]=useState<number|null>(null),[busy,setBusy]=useState(false);
 useEffect(()=>{
  let live=true;
  void (window.tongpin as any)?.maintenanceInfo().then((value:{chatDays?:number})=>{if(live)setDays(value.chatDays??15)}).catch((error:Error)=>onMessage(error.message));
  return()=>{live=false};
 },[]);
 async function change(chatDays:number){
  setBusy(true);
  try{
   const value=await (window.tongpin as any).maintenanceConfigure({chatDays});
   setDays(value.chatDays);onMessage(lt('聊天记录保留时间已保存'));
  }catch(error){onMessage((error as Error).message)}
  finally{setBusy(false)}
 }
 return <section className="channel-upload-settings">
  <strong>{lt('聊天记录自动清理')}</strong>
  <label>{lt('聊天记录保留时间')}<select aria-label={lt('聊天记录保留时间')} value={days??15} disabled={days===null||busy} onChange={event=>void change(Number(event.target.value))}>
   <option value={15}>{lt('15 天')}</option><option value={30}>{lt('一个月（30 天）')}</option><option value={0}>{lt('永不删除')}</option>
  </select></label>
  <p>{lt('定时删除超过保留时间的本机聊天记录。此设置也用于本机频道的默认保留时间，频道内可单独调整。')}</p>
 </section>;
}

function ClientUninstall({onMessage}:{onMessage:(message:string)=>void}){
 const native=typeof window==='undefined'?undefined:(window.tongpin as any)?.uninstallClient;
 if(!native)return null;
 const open=(action:'start'|'folder')=>void native({action}).catch((error:Error)=>onMessage(error.message));
 return <section className="channel-upload-settings" aria-label={lt('客户端程序')}>
  <strong><FolderOpen size={17}/>{lt('客户端程序')}</strong>
  <p>{lt('卸载器会列出本机账号和频道资料，并让你选择保留或删除。')}</p>
  <div className="channel-upload-actions">
   <button className="button small outline" onClick={()=>open('folder')}><FolderOpen size={16}/>{lt('打开程序文件所在的位置')}</button>
   <button className="button small outline" onClick={()=>open('start')}><Trash2 size={16}/>{lt('卸载声栖')}</button>
  </div>
 </section>;
}

function OfflineAccounts({onMessage}:{onMessage:(message:string)=>void}){
 const [accounts,setAccounts]=useState<OfflineAccount[]|null>(null),[selected,select]=useState<OfflineAccount|null>(null);
 const [busy,setBusy]=useState(false),[ack,acknowledge]=useState(false),[error,setError]=useState('');
 const storage=typeof window==='undefined'?undefined:(window.tongpin as any)?.offlineStorage as ((data:{action:string;id?:string;confirmed?:boolean;deleteRooms?:boolean})=>Promise<OfflineStorageReply>)|undefined;
 useEffect(()=>{
  let active=true;
  if(storage)void storage({action:'list'}).then(result=>{if(active)setAccounts(result.accounts);}).catch(cause=>{if(active)setError(cause.message);});
  return()=>{active=false;};
 },[storage]);
 if(!storage)return null;
 const bytes=(value:number)=>value>=1024**3?(value/1024**3).toFixed(2)+' GB':value>=1024**2?(value/1024**2).toFixed(1)+' MB':value>=1024?Math.round(value/1024)+' KB':value+' B';
 async function remove(){
  if(!storage||!selected||busy||selected.rooms&&!ack)return;
  setBusy(true);setError('');
  try{
   const result=await storage({action:'remove',id:selected.id,confirmed:true,deleteRooms:ack});
   setAccounts(result.accounts);select(null);acknowledge(false);
   if(result.removed)onMessage(lt(result.cleanupPending?'离线账号已删除，部分缓存暂未释放':'离线账号和本机资料已删除'));
  }catch(cause){setError((cause as Error).message);}
  finally{setBusy(false);}
 }
 return <section className="channel-upload-settings offline-storage" aria-label={lt('离线账号占用')}>
  <strong><Users size={17}/>{lt('离线账号占用')}</strong>
  <p>{lt('在这里管理这台电脑上的离线账号。占用为本机资料的估算值。')}</p>
  {accounts===null&&!error&&<p role="status">{lt('正在读取…')}</p>}
  {accounts?.length===0&&<p>{lt('这台电脑还没有离线账号')}</p>}
  {accounts?.map(account=><div className="offline-account-row" key={account.id}>
   <span className="avatar sage">{account.avatar?<img src={account.avatar} alt=""/>:account.name.slice(0,1)}</span>
   <div><strong>{account.name}</strong><small>{account.email} · {lt('约 {0}',bytes(account.bytes))}</small></div>
   {account.active?<small>{lt('正在使用')}</small>:<button className="icon-btn" disabled={busy} aria-label={lt('删除离线账号 {0}',account.name)} title={lt('删除离线账号')}
    onClick={()=>{select(account);acknowledge(false);setError('');}}><Trash2 size={16}/></button>}
  </div>)}
  {selected&&<div className="offline-account-confirm" role="group" aria-label={lt('确认删除离线账号')}>
   <p>{lt('永久删除「{0}」及其在这台电脑上的账号资料？',selected.name)}</p>
   <small>{lt('手动下载到其他位置的文件和服务器上的账号资料会保留。')}</small>
   {selected.rooms>0&&<label><input type="checkbox" checked={ack} disabled={busy} onChange={event=>acknowledge(event.target.checked)}/>{lt('同时删除该账号创建的 {0} 个本机频道及其文件和聊天记录',selected.rooms)}</label>}
   <div><button className="button outline small" disabled={busy} onClick={()=>select(null)}>{lt('取消')}</button>
    <button className="button small danger" disabled={busy||!!selected.rooms&&!ack} onClick={()=>void remove()}>{lt(busy?'正在删除…':'永久删除')}</button></div>
  </div>}
  {error&&<p role="alert">{lt(error)}</p>}
 </section>;
}
type UploadLocation={rooms:{id:string,name:string}[],room?:string,path?:string,custom?:boolean,error?:string,canceled?:boolean};
export function ChannelUploadSettings({onMessage}:{onMessage:(message:string)=>void}){
 const [info,setInfo]=useState<UploadLocation|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const storage=typeof window==='undefined'?undefined:window.tongpin?.attachmentStorage;
 useEffect(()=>{
  if(!storage)return;
  let live=true;
  void storage({action:'list'}).then(value=>{if(live)setInfo(value)}).catch(e=>{if(live)setError(e.message)});
  return()=>{live=false};
 },[storage]);
 async function change(action:'list'|'choose'|'reset',room?:string){
  if(!storage||busy)return;
  setBusy(true);setError('');
  try{
   const next:UploadLocation=await storage({action,room});
   setInfo(next);
   if(!next.canceled&&action!=='list')onMessage(lt('频道上传位置已更新'));
  }catch(e){setError((e as Error).message)}
  finally{setBusy(false)}
 }
 if(!storage)return null;
 return <section className="channel-upload-settings" aria-label={lt('频道上传文件位置')}>
  <strong><FolderOpen size={17}/>{lt('频道上传文件位置')}</strong>
  <p>{lt('每个本机频道可以选不同的上传目录。更改后立即用于新上传，已有文件仍可从原位置下载。')}</p>
  {info?.rooms.length?<>
   <label>{lt('选择频道')}<select aria-label={lt('选择频道')} value={info.room} disabled={busy} onChange={e=>void change('list',e.target.value)}>{info.rooms.map(room=><option key={room.id} value={room.id}>{room.name}</option>)}</select></label>
   {info.path&&<code>{info.path}</code>}
   <div className="channel-upload-actions">
    <button className="button small outline btn" disabled={busy} onClick={()=>void change('choose',info.room)}><FolderOpen size={16}/>{lt('更改上传目录')}</button>
    {info.custom&&<button className="text-button" disabled={busy} onClick={()=>void change('reset',info.room)}>{lt('恢复默认位置')}</button>}
   </div>
  </>:!error&&<p>{lt(info?'还没有可管理的本机频道':'正在读取…')}</p>}
  {(error||info?.error)&&<p role="alert">{lt(error||info?.error||'')}</p>}
 </section>;
}
export function StorageSettings({onMessage}:{onMessage:(message:string)=>void}){const[info,setInfo]=useState<any>(null),[busy,setBusy]=useState(false);useEffect(()=>{void window.tongpin?.storageInfo().then(setInfo).catch(error=>onMessage(error.message))},[]);async function choose(){if(!window.tongpin)return;setBusy(true);try{const selected=await window.tongpin.storageChoose();if(selected.canceled)return;const next=await window.tongpin.storageConfigure({base:selected.path});setInfo(next);onMessage(next.restartRequired?lt("保存位置已修改，重启后生效"):lt("继续使用当前保存位置"))}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}return <div className="storage-settings"><MaintenancePanel onMessage={onMessage}/><ChatHistorySettings onMessage={onMessage}/><OfflineAccounts onMessage={onMessage}/><AttachmentDownloadSettings/><ChannelUploadSettings onMessage={onMessage}/><ClientUninstall onMessage={onMessage}/><strong><FolderOpen size={17}/>{lt("本机频道保存位置")}</strong><p>{lt("本机创建的频道、文件和聊天记录保存在这里。服务器频道请在服务端管理页更改。")}</p><code>{info?.root||lt("正在读取…")}</code><button className="button full outline" disabled={busy||!info} onClick={()=>void choose()}>{lt("选择保存文件夹")}</button>{info?.error&&<p role="alert">{lt(info.error)}</p>}{info?.restartRequired&&<div className="storage-pending"><strong>{lt("重启后生效")}</strong><code>{info.pending}</code><p>{lt("重启时会迁移现有频道资料。当前通话将断开，完成后可重新进入。")}</p><button className="button full" disabled={busy} onClick={()=>{setBusy(true);void window.tongpin?.restart().catch(e=>{setBusy(false);onMessage(e.message)})}}><RotateCcw size={16}/>{lt("立即重启并迁移")}</button><small>{lt("稍后重启也会生效。")}</small></div>}</div>}
