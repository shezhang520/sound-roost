'use client';
import {ProfileFriendCard} from './ProfileFriendCard';
import {Mic,Headphones,Camera,Monitor,Music2,Moon,ShieldCheck,UserMinus,UserRound,Volume2} from 'lucide-react';import {MemberFingerprint} from './MemberPanel';import {tr as t} from '../../lib/language.mjs';
export function MemberProfile({friends,onConfigureFriends,onFriendError,member,self,voice,night,onNight,share,music,onMusic,onVoice,onShare,owner,mayKick,secure,busy,onRole,onModerate,onKick,onDone}:{friends?:any,onConfigureFriends?:()=>void,onFriendError?:(s:string)=>void,member:any,self:boolean,voice:number,night:boolean,onNight:(enabled:boolean)=>void,share:number,music:number,onMusic:(n:number)=>void,onVoice:(n:number)=>void,onShare:(n:number)=>void,owner:boolean,mayKick:boolean,secure:boolean,busy:boolean,onRole:()=>void,onModerate:(kind:string,blocked:boolean)=>void,onKick:()=>void,onDone:()=>void}){
 if(!member)return null;const robot=member.role==='robot',role=robot?'机器人':member.role==='owner'?'房主':member.role==='admin'?'管理员':'成员';
 const controls=[{kind:'mic',bit:1,label:'麦克风',icon:Mic,on:!!member.mic},{kind:'audio',bit:2,label:'房间声音',icon:Headphones,on:!member.deaf},{kind:'camera',bit:4,label:'摄像头',icon:Camera,on:!!member.camera},{kind:'screen',bit:8,label:'屏幕共享',icon:Monitor,on:!!member.sharing},{kind:'music',bit:16,label:'一起听',icon:Music2,on:!!member.music}];
 const slider=(label:string,value:number,change:(n:number)=>void,Icon:any,max=100)=><label className="profile-volume"><span><Icon size={17}/>{t(label)}<output>{Math.round(value*100)}%</output></span><input aria-label={t(label)} type="range" min="0" max={max} value={Math.round(value*100)} onChange={e=>change(Number(e.target.value)/100)}/></label>;
 return <div className="member-profile"><div className="member-profile-cover"><span/><i/></div><header><div className="member-profile-avatar">{member.avatar?<img src={member.avatar} alt=""/>:member.name.slice(0,1)}</div><span className={'role-badge '+member.role}>{t(role)}</span><h2 id="modal-title">{member.name}</h2><p><i/>{t('正在这个频道里')}{self?' · '+t('你自己'):''}</p></header><div className="member-profile-body">{!robot&&<ProfileFriendCard friends={friends} self={self} identityKey={member.identity_key} onConfigure={onConfigureFriends} onError={onFriendError||(()=>{})}/>}{!self&&<section><h3><Volume2 size={17}/>{t('我听到的声音')}</h3>{robot?slider('一起听音量',music,onMusic,Music2):<><div className="profile-speech"><label className="profile-night-voice"><Moon size={16}/><span>{t('夜间模式')}<small>{t('单独放大这位成员的说话声，最高 1000%。')}</small></span><input type="checkbox" aria-label={t('夜间模式')} checked={night} onChange={e=>onNight(e.target.checked)}/></label>{slider('说话音量',voice,onVoice,Mic,night?1000:100)}</div>{slider('屏幕共享音量',share,onShare,Monitor)}</>}<small>{t('只调整你的收听音量，不影响其他成员。')}</small></section>}<section><h3><ShieldCheck size={17}/>{secure&&mayKick?t('设备与权限'):t('当前设备状态')}</h3><div className="profile-device-grid">{controls.filter(c=>!robot||c.kind==='music').map(c=>{const blocked=!!(member.media_locks&c.bit),Icon=c.icon;return <div className={'profile-device '+(blocked?'blocked':c.on?'on':'off')} key={c.kind}><Icon size={19}/><div><strong>{t(c.label)}</strong><small>{t(blocked?'已限制':c.on?'已开启':'已关闭')}</small></div>{secure&&mayKick&&<button disabled={busy} onClick={()=>onModerate(c.kind,!blocked)}>{t(blocked?'允许':'限制')}</button>}</div>})}</div></section>{owner&&!self&&!robot&&<button className="button outline full" disabled={busy} onClick={onRole}><UserRound size={16}/>{t(member.role==='admin'?'取消管理员权限':'设为管理员')}</button>}<MemberFingerprint identityKey={member.identity_key} owner={member.role==='owner'}/><footer>{mayKick&&<button type="button" className="member-remove-button" disabled={busy} onClick={onKick}><UserMinus size={16}/>{t('移出频道')}</button>}<button className="button small" onClick={onDone}>{t('完成')}</button></footer></div></div>
}


export function ChannelMemberProfile({member,friends,onError,onConfigure}:{member:{name:string;avatar?:string;identity_key?:string;online:boolean};
 friends:any;onError:(message:string)=>void;onConfigure:()=>void}){
 return <div className="member-profile">
  <div className="member-profile-cover"><span/><i/></div>
  <header>
   <div className="member-profile-avatar">{member.avatar?<img src={member.avatar} alt=""/>:member.name.slice(0,1)}</div>
   <h2 id="modal-title">{member.name}</h2>
   <p>{t(member.online?'在线':'离线')}</p>
  </header>
  <div className="member-profile-body">
   <p>{t('成为好友后可以私聊。')}</p>
   {member.identity_key?<ProfileFriendCard friends={friends} identityKey={member.identity_key} onError={onError} onConfigure={onConfigure} requestLabel="发送好友申请"/>
    :<small>{t('这个成员还未提供好友身份，暂时无法发送申请。')}</small>}
  </div>
 </div>;
}
