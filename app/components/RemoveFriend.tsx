'use client';
import {useEffect,useState} from 'react';import {createPortal} from 'react-dom';import {UserMinus} from 'lucide-react';import {tr as t} from '../../lib/language.mjs';
export function requestRemoveFriend(friend:any){window.dispatchEvent(new CustomEvent('tongpin-remove-friend',{detail:friend}))}
export function RemoveFriend({onError,onRemoved}:{onError:(s:string)=>void,onRemoved?:(key:string)=>void}){
 const [friend,S]=useState<any>(null),[busy,B]=useState(false);
 useEffect(()=>{const show=(e:Event)=>S((e as CustomEvent).detail);window.addEventListener('tongpin-remove-friend',show);return()=>window.removeEventListener('tongpin-remove-friend',show)},[]);
 if(!friend)return null;
 return createPortal(<div className="friend-remove-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget&&!busy)S(null)}}><section className="friend-remove-dialog" role="alertdialog" aria-modal="true" aria-labelledby="friend-remove-title"><UserMinus size={32}/><h2 id="friend-remove-title">{t('是否删除好友？')}</h2><p>{t('删除 {0} 后，将不再共享在线状态和房间入口。',friend.name)}</p><div><button className="button outline" disabled={busy} onClick={()=>S(null)}>{t('取消')}</button><button className="button" disabled={busy} autoFocus onClick={async()=>{B(true);try{await(window.tongpin as any).friendsAction({action:'remove',key:friend.key});onRemoved?.(friend.key);S(null);window.dispatchEvent(new Event('tongpin-friends-changed'))}catch(e){onError((e as Error).message)}finally{B(false)}}}>{busy?t('正在删除…'):t('是，删除好友')}</button></div></section></div>,document.body)
}
