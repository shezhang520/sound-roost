'use client';
import {AudioLines,Camera,Check,ChevronRight,KeyRound,Laptop,LogOut,Mail,Pencil,Settings,ShieldCheck} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {ProfileFriendCard} from './ProfileFriendCard';
import {AvatarEditor} from './AvatarEditor';

type ProfileUser={id:string;name:string;email:string;avatar?:string;accountMode?:'online'|'offline';onlineVerified?:boolean};
type Props={friends?:any;onConfigureFriends?:()=>void;user:ProfileUser|null;desktop:boolean;remembered:boolean;busy:boolean;
 onSaved:(user:ProfileUser)=>void;onError:(message:string)=>void;onName:()=>void;
 onPassword:()=>void;onRecovery:()=>void;onForget:()=>void;onSettings:()=>void;onLogout:()=>void};

export function AccountProfile({friends,onConfigureFriends,user,desktop,remembered,busy,onSaved,onError,onName,onPassword,onRecovery,onForget,onSettings,onLogout}:Props){
 const name=user?.name||t('你');
 return <div className="account-profile">
  <header className="account-header">
   <span className="account-eyebrow"><AudioLines size={15}/> {t('属于你的声栖')}</span>
   <h2 id="modal-title">{t('我的个人资料')}</h2>
   <p>{t('管理你的头像、名字和登录信息。')}</p>
   <div className="account-header-art" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></div>
  </header>
  <div className="account-body">
   <aside className="account-identity">
    <AvatarEditor hasAvatar={!!user?.avatar} onSaved={onSaved} onError={onError} trigger={<span className="account-avatar-edit">
     <span className="account-avatar">{user?.avatar?<img src={user.avatar} alt={t('我的头像')}/>:name.slice(0,1).toUpperCase()}</span>
     <span className="account-avatar-camera" aria-hidden="true"><Camera size={15}/></span>
     <span className="sr-only">{t('更换我的头像')}</span>
    </span>}/>
    <strong className="account-display-name">{name}</strong>
    <span className="account-signin"><i/>{t('离线登录')}</span>
    <p>{t('点击头像，换一个新模样。')}</p>
   </aside>
   <div className="account-details">{desktop&&<ProfileFriendCard self friends={friends} onError={onError} onConfigure={onConfigureFriends}/>}
    <section aria-labelledby="account-info-title"><h3 id="account-info-title">{t('账号信息')}</h3>
     <div className="account-field"><span><small>{t('用户名')}</small><strong>{name}</strong></span><button type="button" disabled={busy} className="account-edit-name" onClick={onName}><Pencil size={14}/>{t('编辑')}</button></div>
     <div className="account-field account-email"><span><small><Mail size={13}/>{t('登录邮箱')}</small><strong>{user?.email}</strong></span><span className="account-private-tag"><ShieldCheck size={12}/>{t('登录资料')}</span></div>
    </section>
    <section aria-labelledby="account-security-title"><h3 id="account-security-title">{t('安全与登录')}</h3>
     <button type="button" className="account-action" disabled={busy} onClick={onPassword}><span className="account-action-icon"><KeyRound size={19}/></span><span><strong>{t('更改密码')}</strong><small>{t('登录后即可设置新密码')}</small></span><ChevronRight size={17}/></button>
     <button type="button" className="account-action" disabled={busy} onClick={onRecovery}><span className="account-action-icon"><ShieldCheck size={19}/></span><span><strong>{t('管理恢复码')}</strong><small>{t('忘记密码时，用它找回账号')}</small></span><ChevronRight size={17}/></button>
     {desktop&&<div className="account-remember"><Laptop size={17}/><span>{t('此电脑的登录状态')}<small>{t(remembered?'已记住登录':'未记住登录')}</small></span>{remembered?<button type="button" disabled={busy} onClick={onForget}>{t('取消记住')}</button>:<Check size={15}/>}</div>}
    </section>
   </div>
  </div>
  <footer className="account-footer"><button type="button" disabled={busy} className="account-settings-link" onClick={onSettings}><Settings size={16}/>{t('设备与连接设置')}<ChevronRight size={14}/></button><button type="button" disabled={busy} className="account-logout" onClick={onLogout}><LogOut size={16}/>{t('退出登录')}</button></footer>
 </div>;
}
