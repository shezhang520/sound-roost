'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,Compass,X} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';

export type TourPage='home'|'friends'|'channels';
const stepsByPage={
 home:[
  {target:'.sidebar [data-channel-area], [data-tour-rooms]',title:'创建或加入频道',text:'在左侧点击加号创建频道，也可以用朋友发来的邀请码加入。已加入的频道会保存在列表里。',hint:'频道入口'},
  {target:'.workspace-nav button:first-child',title:'随时回到客厅',text:'点「我的客厅」可先回来看好友。双击会断开当前房间的语音，频道仍留在列表里。',hint:'我的客厅'},
  {target:'.app>.friends-panel',title:'看看谁在线',text:'右边显示好友状态。展开后可以打开聊天或配置好友服务，双击右栏分隔线可恢复自动宽度。',hint:'右侧好友栏'},
  {target:'[data-tour-settings]',title:'按自己的方式使用声栖',text:'在全局设置调整设备、连接和语言。在线账号会自动配置好友和更新，离线账号可以手动连接主服务。',hint:'全局设置'},
 ],
 friends:[
  {target:'.workspace-friend-directory',title:'先连接好友服务',text:'如果还没连接，在「我的好友」里填主服务器提供的连接码。频道仍可照常使用。',hint:'好友联络服务'},
  {target:'.workspace-directory-tabs',title:'在好友和频道之间切换',text:'用搜索找好友或频道。可以创建分类，把常用联系人或频道收在一起。',hint:'好友与频道'},
  {target:'.workspace-conversation',title:'打开私聊或发起通话',text:'点一个好友打开聊天，可发文字、图片和文件。好友在线时也可以邀请对方接听 P2P 语音。',hint:'好友私聊'},
 ],
 channels:[
  {target:'.room-heading',title:'先认识频道和房间',text:'左侧一行是一个频道。进入频道后，上方显示当前房间和频道操作，同一个频道可以有多个聊天房间。',hint:'当前频道'},
  {target:'.workspace-room-strip, .modebar',title:'切换频道内的房间',text:'点上方房间即可切换。紫色带盾牌的是管理员房间，旁边数字是在线人数。下次会回到你有权限的上次房间。',hint:'房间切换'},
  {target:'.modebar .tabs',title:'使用一起看',text:'选择「一起看」播放视频。发起人掌控进度，其他成员可以申请暂停、快进或换集。',hint:'一起看'},
  {target:'.modebar .toggle-chat',title:'打开右侧文字聊天',text:'文字、文件和图片属于当前房间。切到公告组可以查看频道通知和任务。',hint:'文字聊天与公告'},
  {target:'[data-tour-controls]',title:'控制语音与共享',text:'底栏可选择设备、打开麦克风和摄像头，也可以共享屏幕或一起听。每个聊天房间的声音和画面各自独立。',hint:'通话与共享'},
  {target:'.room-heading-actions',title:'邀请、查看与管理成员',text:'「邀请朋友」可复制频道码。在成员列表右键可调节音量，具备权限的管理员还可以用菜单或拖放移动成员。',hint:'成员与邀请'},
  {target:'.sidebar [data-channel-area]',title:'整理常用频道',text:'用左侧搜索和文件夹整理频道。右键可设消息免打扰、标记已读或退出频道。',hint:'频道列表'},
 ],
};
const pageLabel:Record<TourPage,string>={home:'我的客厅',friends:'我的好友',channels:'频道'};
export const tourSeen='tp_welcome_tour_v1';
export const tourPageKey=(page:TourPage)=>'tp_welcome_tour_v2:'+page;
export const tourPages:TourPage[]=['home','friends','channels'];

export function WelcomeTour({page,onClose}:{page:TourPage,onClose:()=>void}){
 const [step,S]=useState(0),[rect,R]=useState<DOMRect|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const steps=stepsByPage[page],item=steps[step],last=step===steps.length-1;
 useEffect(()=>{const element=dialog.current;if(element&&!element.open)element.showModal();return()=>element?.close()},[]);
 useEffect(()=>{
  const target=Array.from(document.querySelectorAll<HTMLElement>(item.target)).find(node=>node.getBoundingClientRect().width>0&&node.getBoundingClientRect().height>0);
  if(target instanceof HTMLElement)target.scrollIntoView({block:'nearest',inline:'nearest'});
  const update=()=>{
   const box=target?.getBoundingClientRect();
   if(box&&box.width>0&&box.height>0)R(box);else R(null);
  };
  const observer=new ResizeObserver(update);
  if(target)observer.observe(target);
  window.addEventListener('resize',update);
  window.addEventListener('scroll',update,true);
  update();
  return()=>{observer.disconnect();window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true)};
 },[item]);
 const forward=()=>last?onClose():S(step+1);
 return <dialog ref={dialog} className="welcome-tour" aria-label={t('新手教程')} onCancel={event=>{event.preventDefault();onClose()}}
  onKeyDown={event=>{if(event.key==='ArrowRight'){event.preventDefault();forward()}if(event.key==='ArrowLeft'&&step){event.preventDefault();S(step-1)}}}>
  {rect?<div className="tour-highlight" style={{left:rect.left-5,top:rect.top-5,width:rect.width+10,height:rect.height+10}} aria-hidden="true"><b>{step+1}</b></div>:<div className="tour-shade"/>}
  <section className={'tour-card'+(rect&&rect.bottom>window.innerHeight*.64?' tour-card-top':'')}>
   <header><span><Compass size={16}/> {t(pageLabel[page])} · {t('新手教程')}</span><small>{t('第 {0} / {1} 步',step+1,steps.length)}</small><button type="button" aria-label={t('跳过教程')} onClick={onClose}><X size={17}/></button></header>
   <div className="tour-progress" aria-hidden="true"><i style={{width:(step+1)/steps.length*100+'%'}}/></div>
   <p className="tour-hint">{t(item.hint)}</p><h2>{t(item.title)}</h2><p>{t(item.text)}</p>
   <footer><button type="button" className="text-button" onClick={onClose}>{t('跳过教程')}</button><div>
    <button type="button" className="button outline small" disabled={!step} onClick={()=>S(step-1)}><ArrowLeft size={15}/>{t('上一步')}</button>
    <button type="button" className="button small" onClick={forward}>{last?t('完成教程'):t('下一步')}{last?<Check size={15}/>:<ArrowRight size={15}/>}</button>
   </div></footer>
  </section>
 </dialog>;
}
