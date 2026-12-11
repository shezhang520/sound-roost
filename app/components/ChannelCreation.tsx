'use client';

import type {FormEventHandler,ReactNode} from 'react';
import {ArrowRight,ChevronDown,FolderOpen,Globe,Hash,Link,Network,Plus,Wifi} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {tr as t} from '../../lib/language.mjs';
import {FileQuotaFields,UploadDirectoryField,UploadRateField} from './ChannelStoragePanel';
import '../channel-creation.css';

export type RoomMapping={port:number,externalPort:number,udpPort?:number|null,externalUDPPort?:number|null};
type Mode='lan'|'portmap'|'p2p';
type Origin='sender'|'host'|'archive';
const origins={sender:'发送者电脑',host:'本机',archive:'独立文件存储'} as const;
const portRule=(inside:number,outside:number)=>[inside,outside].every(port=>Number.isInteger(port)&&port>0&&port<=65535)?`${outside} → ${inside}`:'';

export function ChannelDialogTabs({active,disabled,compact=false,onChange}:{active:'create'|'join',disabled:boolean,compact?:boolean,onChange:(value:'create'|'join')=>void}){
 return <div className="channel-dialog-tabs" role="group" aria-label={t('频道操作')}>
  <button type="button" aria-pressed={active==='create'} aria-label={t('新建频道')} disabled={disabled} onClick={()=>onChange('create')}><Plus size={16}/>{t(compact?'新建':'新建频道')}</button>
  <button type="button" aria-pressed={active==='join'} aria-label={t('加入频道')} disabled={disabled} onClick={()=>onChange('join')}><Link size={16}/>{t(compact?'加入':'加入频道')}</button>
 </div>;
}

export function ChannelCreateForm({tabs,roomName,topic,capacity,onName,onTopic,onCapacity,network,files,
 busy,submitting,blocked,onSubmit,onCancel}:{
 tabs?:ReactNode;roomName:string;topic:string;capacity:string;onName:(value:string)=>void;onTopic:(value:string)=>void;onCapacity:(value:string)=>void;
 network?:ReactNode;files?:ReactNode;busy:boolean;submitting:boolean;blocked?:boolean;onSubmit:FormEventHandler<HTMLFormElement>;onCancel:()=>void;
}){
 return <>
  <header className="channel-create-header">
   <span className="channel-create-mark" aria-hidden><Hash size={22}/></span>
   <h2 id="modal-title">{t('新建频道')}</h2>
   {tabs}
  </header>
  <form className="channel-create-form" onSubmit={onSubmit}>
   <div className="channel-create-scroll">
    <div className="channel-create-card channel-basics">
     <label>{t('频道名称')}
      <input autoFocus required maxLength={40} value={roomName} onChange={event=>onName(event.target.value)} placeholder={t('例如：今晚不打烊')}/>
     </label>
     <label>{t('频道人数上限')}
      <input type="number" min="0" step="1" required value={capacity} onChange={event=>onCapacity(event.target.value)}/>
      <small>{t('0 表示不限')}</small>
     </label>
     <label className="channel-description">{t('频道简介')}<small>{t('选填')}</small>
      <input maxLength={100} value={topic} onChange={event=>onTopic(event.target.value)}/>
     </label>
    </div>
    {network}
    {files}
   </div>
   <footer className="channel-create-footer">
    <button type="button" className="button outline" disabled={busy} onClick={onCancel}>{t('取消')}</button>
    <button type="submit" className="button" aria-busy={submitting} disabled={busy||blocked}>
     {submitting?<><LoadingRing size={16}/>{t('正在创建频道…')}</>:<>{t('创建并进入')}<ArrowRight size={17}/></>}
    </button>
   </footer>
  </form>
 </>;
}

type NetworkFields={
 mode:Mode;local:string;external:string;udpLocal:string;udpExternal:string;
 onMode:(value:Mode)=>void;onLocal:(value:string)=>void;onExternal:(value:string)=>void;
 onUDPLocal:(value:string)=>void;onUDPExternal:(value:string)=>void;children?:ReactNode;
};

export function ChannelNetworkFields({mode,local,external,udpLocal,udpExternal,onMode,onLocal,onExternal,onUDPLocal,onUDPExternal,children}:NetworkFields){
 const modes=[
  {key:'lan',name:'局域网',hint:'同一 Wi-Fi 或网线网络',Icon:Wifi},
  {key:'portmap',name:'端口映射',hint:'使用公网映射端口',Icon:Network},
  {key:'p2p',name:'P2P 自动联机',hint:'创建后分享邀请码',Icon:Globe},
 ] as const;
 const inside=Number(local),outside=Number(external||local);
 const rule=portRule(inside,outside),udpRule=rule&&portRule(Number(udpLocal||inside),Number(udpExternal||outside));
 return <fieldset className="channel-create-card channel-network">
  <legend>{t('连接方式')}</legend>
  <div className="channel-network-options">
   {modes.map(({key,name,hint,Icon})=><label key={key} className={'channel-network-choice'+(mode===key?' chosen':'')}>
    <input type="radio" name="network-mode" aria-label={t(name)} value={key} checked={mode===key} onChange={()=>onMode(key)}/>
    <Icon size={19} aria-hidden/>
    <span><strong>{t(name)}</strong><small>{t(hint)}</small></span>
   </label>)}
  </div>
  {mode==='portmap'&&<section className="channel-port-fields" aria-label={t('频道端口映射')}>
   <div className="channel-port-inputs">
    <label>{t('本机 TCP 端口')}<input type="number" inputMode="numeric" min="1" max="65535" step="1" required value={local} onChange={event=>onLocal(event.target.value)} placeholder={t('输入端口')}/></label>
    <label>{t('外部 TCP 端口')}<input type="number" inputMode="numeric" min="1" max="65535" step="1" value={external} onChange={event=>onExternal(event.target.value)} placeholder={t('与本机端口相同')}/></label>
    <label>{t('本机 UDP 端口')}<input type="number" inputMode="numeric" min="1" max="65535" step="1" value={udpLocal} onChange={event=>onUDPLocal(event.target.value)} placeholder={t('沿用本机 TCP 端口号')}/></label>
    <label>{t('外部 UDP 端口')}<input type="number" inputMode="numeric" min="1" max="65535" step="1" value={udpExternal} onChange={event=>onUDPExternal(event.target.value)} placeholder={t('沿用外部 TCP 端口号')}/></label>
   </div>
   <div className="channel-port-help">
    <small>{t('语音优先走 UDP。在映射工具中另加 UDP 规则，留空时使用对应的 TCP 端口号。')}</small>
    {rule&&<div className="channel-port-route" aria-label={t('外部端口 → 本机端口')}><code>TCP {rule}</code>{udpRule&&<code>UDP {udpRule}</code>}</div>}
   </div>
  </section>}
  {mode==='p2p'&&<div className="channel-network-extra"><p>{t('声栖会启动公网联络入口。重启后请重新复制邀请码。')}</p>{children}</div>}
 </fieldset>;
}

export function ChannelFileOptions({origin,directory,archiveCode,quota,unit,rate,onOrigin,onArchiveCode,onQuota,onUnit,onRate,onChoose,onError}:{
 origin:Origin;directory:string;archiveCode:string;quota:string;unit:string;rate:string;onOrigin:(origin:Origin)=>void;
 onArchiveCode:(code:string)=>void;onQuota:(value:string)=>void;onUnit:(value:string)=>void;onRate:(value:string)=>void;
 onChoose:()=>Promise<void>;onError:(error:string)=>void;
}){
 return <details className="channel-file-options" onInvalidCapture={event=>{event.currentTarget.open=true}}>
  <summary>
   <FolderOpen size={19} aria-hidden/>
   <span><strong>{t('群文件设置')}</strong><small>{[t(origins[origin]),quota&&quota+' '+unit,rate&&rate+' KB/s'].filter(Boolean).join(' · ')}</small></span>
   <ChevronDown size={17} className="channel-file-chevron" aria-hidden/>
  </summary>
  <div className="channel-file-fields">
   <label className="channel-file-origin">{t('群文件原件保存位置')}
    <select value={origin} onChange={event=>onOrigin(event.target.value as Origin)}>
     {Object.entries(origins).map(([value,name])=><option key={value} value={value}>{t(name)}</option>)}
    </select>
    <small>{t(origin==='sender'?'发送者在频道时可以下载原件。':origin==='host'?'原件使用本机的磁盘和带宽。':'原件存到独立开服端，发送者下线后仍可下载。')}</small>
   </label>
   {origin==='host'&&<UploadDirectoryField path={directory} onChoose={onChoose} onError={onError}/>}
   {origin==='archive'&&<label className="channel-file-origin">{t('独立文件存储码')}
    <input type="password" required autoComplete="off" value={archiveCode} onChange={event=>onArchiveCode(event.target.value)}/>
   </label>}
   <FileQuotaFields amount={quota} unit={unit} onAmount={onQuota} onUnit={onUnit}/>
   <UploadRateField value={rate} onChange={onRate}/>
  </div>
 </details>;
}
