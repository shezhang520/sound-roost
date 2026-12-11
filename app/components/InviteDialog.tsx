'use client';
import {useEffect,useState} from 'react';
import {Check,ChevronDown,Copy,Globe,House,Link,Network,Users} from 'lucide-react';
import {tr as lt} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';
import {P2PLinePicker,useP2PCheck,type P2PEntries} from './P2PLines';

type Scope='public'|'lan';
type Props={
 friends?:any;onFriends?:(state:any)=>void;onError?:(message:string)=>void;
 room:{name:string;avatar?:string;network_mode?:string}|null;
 desktop:boolean;
 lanAddresses:string[];
 lanAddress:string;
 onLanAddress:(address:string)=>void;
 onCopy:(scope:Scope,lineId?:string,format?:'link'|'short'|'legacy')=>Promise<boolean>;
 preferredLine?:string;
 onCreateP2P?:()=>void;
 onConfigureP2P?:()=>void;
};

export function InviteDialog({friends,onFriends,onError,room,desktop,lanAddresses,lanAddress,onLanAddress,onCopy,preferredLine,onCreateP2P,onConfigureP2P}:Props){
 const [inviting,setInviting]=useState(''),[sent,setSent]=useState<string[]>([]);
 const chooseP2P=!!onConfigureP2P,[lines,setLines]=useState<P2PEntries|null>(null),[lineId,setLineId]=useState('');
 const [lineError,setLineError]=useState('');
 const diagnostic=useP2PCheck();
 useEffect(()=>{
  if(!chooseP2P)return;
  let active=true;
  void window.tongpin!.p2pEntryInfo().then(value=>{
   if(active){setLines(value);setLineId(value.entries.some(line=>line.id===preferredLine)?preferredLine!:value.activeId)}
  }).catch((error:Error)=>{if(active)setLineError(error.message)});
  return()=>{active=false};
 },[chooseP2P,preferredLine]);
 const publicReady=!chooseP2P||!!lineId;
 async function invite(key:string){if(inviting||!publicReady)return;setInviting(key);try{const result=await(window.tongpin as any).friendsRoom({action:'invite',key,...(chooseP2P?{lineId}:{})});onFriends?.(result);setSent(v=>[...v,key]);window.dispatchEvent(new Event('tongpin-friends-changed'))}catch(e){onError?.((e as Error).message)}finally{setInviting('')}}
 const [copying,setCopying]=useState<Scope|null>(null),[copied,setCopied]=useState<Scope|null>(null);
 const local=desktop&&room?.network_mode==='lan',primary:Scope=local?'lan':'public';
 async function copy(scope:Scope,format:'link'|'short'|'legacy'='link'){if(copying||scope==='public'&&!publicReady)return;setCopying(scope);try{if(await onCopy(scope,scope==='public'&&chooseP2P?lineId:undefined,format))setCopied(scope)}finally{setCopying(null)}}
 const ModeIcon=local?House:Globe;
 const networkPicker=<label className="invite-network-picker">{lt('选择局域网 / Radmin 网卡')}<select value={lanAddress} onChange={e=>{onLanAddress(e.target.value);setCopied(null)}}>{lanAddresses.map(address=><option key={address} value={address}>{address}</option>)}</select></label>;
 return <div className={'invite-dialog '+(local?'is-local':'is-online')}>
  <span className="invite-mode-icon"><ModeIcon size={27}/></span>
  <span className="invite-mode-label">{lt(local?'同网邀请':desktop?'异地邀请':'邀请朋友')}</span>
  <h2 id="modal-title">{lt(local?'邀请同一网络的朋友':'邀请朋友，一起相聚。')}</h2>
  <div className="invite-room-card"><span>{room?.avatar?<img src={room.avatar} alt=""/>:<Users size={21}/>}</span><div><small>{lt('即将加入的房间')}</small><strong>{room?.name||lt('我的房间')}</strong></div><span className="invite-room-type">{lt(local?'局域网':room?.network_mode==='p2p'?'P2P 自建入口':desktop?'端口映射':'在线房间')}</span></div>
  <p className="invite-main-hint">{lt(local?'仅限同一 Wi-Fi、网线或已连接的 Radmin 网络。':'朋友在外地，就点下面的绿色按钮。')}</p>
  {chooseP2P&&<P2PLinePicker entries={lines} error={lineError} lineId={lineId} label="这次邀请使用的线路"
   disabled={!!copying||!!inviting} check={diagnostic.check} onConfigure={onConfigureP2P!}
   onTest={()=>void diagnostic.test({lineId})} onChange={id=>{setLineId(id);setCopied(null);setSent([]);diagnostic.clear()}}/>}
  <button className="button full invite-primary" disabled={!!copying||primary==='public'&&!publicReady} onClick={()=>void copy(primary)}>{copying===primary?<LoadingRing size={21}/>:copied===primary?<Check size={22}/>:<Copy size={21}/>}<span>{lt(copying===primary?'正在准备邀请…':copied===primary?'已复制，发给朋友吧':local?'复制同网邀请':desktop?'复制异地邀请':'复制邀请链接')}</span></button>
  {desktop&&<div className="invite-code-actions">
   <button type="button" className="text-button" disabled={!!copying||!local&&!publicReady} onClick={()=>void copy(primary,'short')}>{lt('复制短邀请码')}</button>
   <button type="button" className="text-button" disabled={!!copying||!local&&!publicReady} onClick={()=>void copy(primary,'legacy')}>{lt('复制兼容邀请码')}</button>
  </div>}
  {desktop&&friends?.configured&&<section className="invite-friends"><header><Users size={17}/><strong>{lt('直接邀请在线好友')}</strong></header>{friends.error?<p>{lt('好友服务暂不可达，请刷新或重新配置')}</p>:friends.roomActions!==1?<p>{lt('请将主服务器更新到 1.3.0，以使用好友房间申请和邀请')}</p>:<>{friends.contacts?.filter((f:any)=>f.state==='accepted'&&f.online).map((f:any)=><button key={f.key} disabled={!publicReady||!!inviting||sent.includes(f.key)} onClick={()=>void invite(f.key)}><span className="avatar sage">{f.name.slice(0,1)}</span><span>{f.name}</span>{inviting===f.key?<LoadingRing size={16}/>:sent.includes(f.key)?<small><Check size={13}/>{lt('已邀请')}</small>:<small>{lt('邀请')}</small>}</button>)}{!friends.contacts?.some((f:any)=>f.state==='accepted'&&f.online)&&<p>{lt('暂时没有在线好友')}</p>}</>}</section>}
  {local?<>
   {onCreateP2P&&<button className="invite-switch-online" disabled={!!copying} onClick={onCreateP2P}><Globe size={16}/>{lt('朋友在外地？创建 P2P 房间')}</button>}
   <details className="invite-local-options"><summary><Network size={16}/>{lt('选择网卡 / Radmin')}<ChevronDown size={15}/></summary><div>{networkPicker}</div></details>
  </>:desktop&&<details className="invite-local-options"><summary><Network size={16}/>{lt('同一网络 / Radmin 邀请')}<ChevronDown size={15}/></summary><div><p>{lt('已在同一网络或已组网的朋友，才用这个。')}</p>{networkPicker}<button className="button full outline invite-local-copy" disabled={!!copying} onClick={()=>void copy('lan')}>{copying==='lan'?<LoadingRing size={17}/>:copied==='lan'?<Check size={17}/>:<Link size={17}/ >}{lt(copied==='lan'?'已复制同网邀请':'复制同网邀请')}</button></div></details>}
 </div>;
}
