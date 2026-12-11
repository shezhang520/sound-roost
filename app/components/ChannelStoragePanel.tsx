'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {FolderOpen,HardDrive,TriangleAlert} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {copyText} from './ContextMenu';
import {fileSize} from '../../lib/client-files';
import {GiB,MiB,DEFAULT_FILE_QUOTA,DEFAULT_UPLOAD_KBPS,fileQuotaFromForm,requireUploadRate} from '../../lib/channel-storage.mjs';

export type FileUsage={quota:number;used:number;count:number;remaining:number|null};
type DiskSpace={total:number|null;free:number|null;low:boolean;available:boolean};
export type ChannelStorageStatus={mode:'server'|'local';origin:'sender'|'host'|'archive';localOrigin:'sender'|'host';archiveConfigured:boolean;uploadKBps:number;path?:string;dedicated?:boolean;relayMinutes:number;chatDays?:number;low:boolean;usage:FileUsage;records?:DiskSpace;attachments?:DiskSpace};

function quotaInput(bytes:number){
 const value=bytes||DEFAULT_FILE_QUOTA;
 return {amount:String(value%GiB===0?value/GiB:value/MiB),unit:value%GiB===0?'GB':'MB'};
}
export function FileQuotaFields({bytes,amount,unit,onAmount,onUnit}:{bytes?:number;amount?:string;unit?:string;onAmount?:(value:string)=>void;onUnit?:(value:string)=>void}){
 const initial=quotaInput(bytes||0);
 return <fieldset className="file-quota-fields">
  <legend>{t('群文件容量')}</legend>
  <div><input name="quotaAmount" type="number" required min="0.001" step="any" aria-label={t('群文件容量')}
   {...(amount===undefined?{defaultValue:initial.amount}:{value:amount,onChange:event=>onAmount?.(event.target.value)})}/>
  <select name="quotaUnit" aria-label={t('容量单位')}
   {...(unit===undefined?{defaultValue:initial.unit}:{value:unit,onChange:event=>onUnit?.(event.target.value)})}>
   <option value="MB">MB</option><option value="GB">GB</option>
  </select></div>
  <small>{t('只计算群文件原件，文字记录和缩略图不计入。')}</small>
 </fieldset>;
}

export function FileQuotaBar({usage}:{usage:FileUsage}){
 const {quota,used,count,remaining}=usage;
 return <section className="file-quota-meter" aria-label={t('群文件空间')}>
  {quota>0&&<progress max={quota} value={Math.min(quota,used)} aria-label={t('群文件已用容量')}/>}
  <div><span>{t('共 {0} 个文件',count)}</span><strong>{quota?t('已用 {0} / {1}',fileSize(used),fileSize(quota)):t('已用 {0}',fileSize(used))}</strong>
   <span>{remaining===null?t('未设容量上限'):t('剩余 {0}',fileSize(remaining))}</span></div>
 </section>;
}

export function DiskSpaceWarning({text}:{text?:string}){
 return <p role="status" className="channel-disk-warning"><TriangleAlert size={16}/>{t(text||'服务器磁盘剩余空间不足，请清理频道文件或调整保存磁盘。')}</p>;
}

type UploadPathChooser=()=>Promise<{path?:string;canceled?:boolean}>;
type Options={mode:'server'|'local';fileQuotaBytes:number;fileUploadKBps:number;fileOrigin?:'sender'|'host';archiveCode?:string;fileLocalPath?:string;chatDays?:number};
export function UploadRateField({rate=DEFAULT_UPLOAD_KBPS,value,onChange}:{rate?:number;value?:string;onChange?:(value:string)=>void}){
 return <label className="field">{t('成员上传限速（KB/s）')}
  <input name="fileUploadKBps" type="number" min="64" max="102400" step="1" required
   {...(value===undefined?{defaultValue:rate}:{value,onChange:event=>onChange?.(event.target.value)})}/>
  <small>{t('同一频道的文件传输共享这个限额，可按开服机器的网络调整。')}</small>
 </label>;
}
export function UploadDirectoryField({path,onChoose,onError}:{path:string;onChoose:()=>Promise<void>;onError:(message:string)=>void}){
 return <div className="file-directory-field">
  <strong>{t('频道文件保存路径')}</strong><code>{path||t('使用频道默认目录')}</code>
  <button type="button" className="button btn outline small" onClick={()=>void onChoose().catch(error=>onError(error.message))}><FolderOpen size={15}/>{t('选择文件夹')}</button>
 </div>;
}

export function ChannelStoragePanel({load,save,chooseDirectory,makeCode}:{load:()=>Promise<ChannelStorageStatus>;save:(body:Options)=>Promise<ChannelStorageStatus>;chooseDirectory?:UploadPathChooser;makeCode?:()=>Promise<{code:string}>}){
 const [directory,setDirectory]=useState(''),[code,setCode]=useState(''),[origin,setOrigin]=useState<'sender'|'host'|'archive'>('sender');
 const initialized=useRef(false);
 const [state,setState]=useState<ChannelStorageStatus|null>(null),[busy,S]=useState(false),[error,E]=useState(''),[saved,F]=useState(false);
 useEffect(()=>{
  let current=true;
  const refresh=()=>void load().then(value=>{if(current){setState(value);if(!initialized.current){initialized.current=true;setOrigin(value.archiveConfigured?'archive':value.localOrigin)}}}).catch(reason=>{if(current)E(reason.message)});
  refresh();
  const timer=setInterval(()=>{if(!document.hidden)refresh()},20000);
  return()=>{current=false;clearInterval(timer)};
 },[]); // The parent keys the panel by channel.
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const values=new FormData(event.currentTarget);
  S(true);E('');F(false);
  try{
   const mode=values.get('retention')==='local'?'local':'server';
   const secret=String(values.get('archiveCode')||'').trim();
   if(origin==='archive'&&!state?.archiveConfigured&&!secret)throw Error('请填写独立文件存储码');
   setState(await save({mode,fileQuotaBytes:fileQuotaFromForm(values.get('quotaAmount'),values.get('quotaUnit')),
    fileUploadKBps:requireUploadRate(Number(values.get('fileUploadKBps'))),chatDays:Number(values.get('chatDays')),
    ...(origin==='archive'?secret?{archiveCode:secret}:{}:{fileOrigin:origin,archiveCode:''}),
    ...(directory?{fileLocalPath:directory}:{})}));
   setDirectory('');
   F(true);
  }catch(reason){E((reason as Error).message)}
  finally{S(false)}
 }
 return <section className="channel-storage-policy">
  <h3><HardDrive size={18}/>{t('频道存储')}</h3>
  {state?<><FileQuotaBar usage={state.usage}/>
   <p>{t(state.origin==='sender'?'原件保存在发送者电脑，收到下载请求时才开始传输。':state.origin==='archive'?'原件由独立文件存储端接收和提供下载，上传者下线后也可访问。':'上传的原件保存在频道主机，可按需下载。')}</p>
   {state.low&&<DiskSpaceWarning/>}
   {((state.records?.free??null)!==null||(state.attachments?.free??null)!==null)&&<div className="channel-disk-detail">
    {state.records?.free!=null&&<small>{t('聊天记录磁盘剩余 {0}',fileSize(state.records.free))}</small>}
    {state.attachments?.free!=null&&<small>{t('附件磁盘剩余 {0}',fileSize(state.attachments.free))}</small>}
   </div>}
   <form key={state.mode+':'+state.usage.quota} onSubmit={submit}>
    <label className="field">{t('聊天记录保存位置')}
     <select aria-label={t('聊天记录保存位置')} name="retention" defaultValue={state.mode}>
      <option value="server">{t('保存在频道主机')}</option>
      <option value="local">{t('仅保存在各电脑')}</option>
     </select>
     <small>{t('设置适用于新消息。各电脑模式下，频道主机只中转 {0} 分钟，各电脑保留已收到的记录。',state.relayMinutes)}</small>
    </label>
    <label className="field">{t('聊天记录保留时间')}
     <select name="chatDays" aria-label={t('聊天记录保留时间')} defaultValue={state.chatDays??15}>
      <option value={15}>{t('15 天')}</option><option value={30}>{t('一个月（30 天）')}</option><option value={0}>{t('永不删除')}</option>
     </select>
     <small>{t('定时删除超过保留时间的频道聊天记录。')}</small>
    </label>
    <label className="field">{t('原件保存位置')}
     <select aria-label={t('原件保存位置')} value={origin} onChange={event=>setOrigin(event.target.value as typeof origin)}>
      <option value="sender">{t('发送者电脑')}</option><option value="host">{t('频道主机')}</option><option value="archive">{t('独立文件存储')}</option>
     </select>
    </label>
    {origin==='archive'&&<label className="field">{t('独立文件存储码')}
     <input name="archiveCode" type="password" autoComplete="off" placeholder={state.archiveConfigured?t('已配置，留空沿用当前入口'):t('粘贴开服端生成的存储码')}/>
    </label>}
    {origin==='host'&&chooseDirectory&&state.path!==undefined&&<UploadDirectoryField path={directory||state.path} onError={E} onChoose={async()=>{
     const value=await chooseDirectory();if(!value.canceled&&value.path)setDirectory(value.path);
    }}/>}
    <FileQuotaFields bytes={state.usage.quota}/>
    <UploadRateField rate={state.uploadKBps}/>
    <button type="submit" className="button btn outline small" disabled={busy}>{t('保存存储设置')}</button>
   </form>
   {makeCode&&<div className="file-directory-field">
    <button type="button" className="button btn outline small" onClick={()=>void makeCode().then(value=>{setCode(value.code);return copyText(value.code)}).catch(reason=>E(reason.message))}>{t('生成并复制独立文件存储码')}</button>
    <small>{t('存储码仅交给信任的房主，使用该入口的文件计入本频道容量。')}</small>
    {code&&<input aria-label={t('独立文件存储码')} readOnly value={code} onFocus={event=>event.target.select()}/>}
   </div>}
  </>:!error&&<small>{t('正在读取存储状态…')}</small>}
  {error&&<p role="alert">{t(error)}</p>}
  {saved&&<small role="status">{t('存储设置已保存')}</small>}
 </section>;
}
