'use client';
import {useEffect,useState} from 'react';
import {Copy,UserPlus,Users,Check} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {copyText} from './ContextMenu';
import {tr as t} from '../../lib/language.mjs';

export function ProfileFriendCard({friends,identityKey,self=false,onError,onConfigure,requestLabel='添加好友'}:{friends:any;identityKey?:string;self?:boolean;onError:(s:string)=>void;onConfigure?:()=>void;requestLabel?:string}){
 const [profile,P]=useState<any>(null),[error,E]=useState(''),[busy,B]=useState(false),[sent,S]=useState(false);
 const available=!!friends?.configured&&!friends?.error,contact=friends?.contacts?.find((c:any)=>c.key===identityKey);
 useEffect(()=>{let live=true;P(null);E('');S(false);if(!self&&available&&identityKey){(window.tongpin as any)?.friendsProfile({key:identityKey}).then((v:any)=>{if(live)P(v)}).catch((e:Error)=>{if(live)E(e.message)})}return()=>{live=false}},[self,available,identityKey,friends?.source]);
 const value=self?friends:profile,code=value?.uid||value?.code;
 async function add(){B(true);try{await(window.tongpin as any).friendsAction({action:'request',key:identityKey});S(true);window.dispatchEvent(new Event('tongpin-friends-changed'))}catch(e){onError((e as Error).message)}finally{B(false)}}
 return <section className="profile-friend-card"><span className="profile-friend-icon"><Users size={21}/></span><div><small>{t(self?'我的好友号码':'好友号码')}</small><strong className={value?.uid?'numeric':''}>{code||t(available&&!error?'正在查询…':'尚未开通')}</strong><p>{t(!friends?.configured?'好友功能为可选项；配置在线好友码后即可使用。':friends?.error?'主服务器连接超时，请重新配置或检查主服务器':error||'仅用于同一主服务器的好友联络')}</p></div><div className="profile-friend-actions">{code&&<button className="icon-btn" aria-label={t('复制好友号码')} onClick={()=>void copyText(code).catch(()=>onError(t('复制失败')))}><Copy size={16}/></button>}{!self&&<button className="button small" disabled={!available||!profile||!!contact||sent||busy} onClick={()=>void add()}>{busy?<LoadingRing size={16}/>:contact||sent?<Check size={16}/>:<UserPlus size={16}/ >}{t(contact?.state==='accepted'?'已是好友':contact||sent?'已发送申请':requestLabel)}</button>}{(!available&&onConfigure)&&<button className="text-button" onClick={onConfigure}>{t('配置好友服务')}</button>}</div></section>;
}
