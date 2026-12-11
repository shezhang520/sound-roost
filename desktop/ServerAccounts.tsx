import {useEffect,useRef,useState} from 'react';
import {RefreshCw,Search,ShieldCheck,Trash2,Users,X} from 'lucide-react';
import {tr as t} from '../lib/language.mjs';
import {LoadingRing} from '../app/components/LoadingRing';

type Account={id:string,name:string,avatar?:string,online:boolean,channel_count:number,owns_room:boolean};
type Detail={id:string,name:string,rooms:{id:string,name:string,owner:boolean}[],canDelete:boolean};
const api=()=>window.tongpin as any;

export function ServerAccounts({onMessage}:{onMessage:(text:string,error?:boolean)=>void}){
 const [query,setQuery]=useState(''),[rows,setRows]=useState<Account[]>([]),[next,setNext]=useState<string|null>(null),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[detail,setDetail]=useState<Detail|null>(null),[error,setError]=useState('');
 const serial=useRef(0);
 async function load(before=''){
  const attempt=++serial.current;setLoading(true);setError('');
  try{
   const result=await api().serverAccounts({search:query,before});
   if(attempt!==serial.current)return;
   setRows(previous=>before?[...previous,...result.users]:result.users);setNext(result.next);
  }catch(e){if(attempt===serial.current)setError(t((e as Error).message))}
  finally{if(attempt===serial.current)setLoading(false)}
 }
 useEffect(()=>{const timer=setTimeout(()=>void load(),query?240:0);return()=>{serial.current++;clearTimeout(timer)}},[query]);
 async function open(user:string){
  if(busy)return;setBusy(true);
  try{setDetail(await api().serverAccount({user}));setError('')}
  catch(e){onMessage(t((e as Error).message),true)}
  finally{setBusy(false)}
 }
 async function remove(){
  if(busy||!detail?.canDelete)return;setBusy(true);
  try{
   const result=await api().serverAccountDelete({user:detail.id,confirmed:true});
   setDetail(null);setRows(old=>old.filter(user=>user.id!==detail.id));
   onMessage(t(result.archived?'服务器账号已删除':'服务器账号已删除，部分聊天归档将在重启后刷新'));
   await load();
  }catch(e){setError(t((e as Error).message))}
  finally{setBusy(false)}
 }
 return <section className="card server-account-list">
  <header className="card-heading"><span className="section-icon"><Users size={22}/></span><div><h2>{t('服务器账号')}</h2><p>{t('管理曾连接过频道的账号，包括从未加入频道的测试账号。')}</p></div><button className="btn" disabled={loading} onClick={()=>void load()}>{loading?<LoadingRing size={16}/>:<RefreshCw size={16}/>}{t('刷新')}</button></header>
  <label className="main-profile-search"><Search size={17}/><input aria-label={t('搜索用户名或账号 ID')} placeholder={t('搜索用户名或账号 ID')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <div className="list" aria-busy={loading}>{rows.map(user=><div className="list-row" key={user.id}><span className="avatar">{user.avatar?<img src={user.avatar} alt=""/>:user.name.slice(0,1)}</span><div><strong>{user.name}</strong><small>{t(user.online?'在线':'离线')} · {t('{0} 个频道',user.channel_count)}</small></div><button className="btn danger" disabled={busy} onClick={()=>void open(user.id)}><Trash2 size={15}/>{t('删除账号')}</button></div>)}</div>
  {!rows.length&&!loading&&<p className="help">{t('没有找到可管理的服务器账号。')}</p>}
  {loading&&<p role="status"><LoadingRing size={15}/> {t('正在加载…')}</p>}
  {next&&<button className="btn" disabled={loading} onClick={()=>void load(next)}>{t('加载更多成员')}</button>}
  {!detail&&error&&<p role="alert" className="bad">{error}</p>}
  {detail&&<div className="workspace-dialog-backdrop" onMouseDown={e=>{if(!busy&&e.target===e.currentTarget)setDetail(null)}}><section className="workspace-dialog" role="dialog" aria-modal="true" aria-label={t('删除服务器账号')} onKeyDown={e=>{if(!busy&&e.key==='Escape'){e.stopPropagation();setDetail(null)}}}>
   <div className="workspace-dialog-header"><ShieldCheck size={21}/><h2>{t('删除服务器账号')}</h2><button className="icon-btn" aria-label={t('关闭')} disabled={busy} onClick={()=>setDetail(null)}><X size={18}/></button></div>
   <strong>{detail.name}</strong><code className="path">{detail.id}</code>
   {!!detail.rooms.length&&<ul className="server-account-channels">{detail.rooms.map(room=><li key={room.id}>{room.name}{room.owner&&' · '+t('房主')}</li>)}</ul>}
   <p>{t(detail.canDelete?'将注销此账号在本服务器的登录并移除频道成员身份。历史消息和文件将以已删除成员的身份保留。':'此账号仍是频道房主。请先在频道管理中处理这些频道。')}</p>
   {error&&<p role="alert">{error}</p>}
   <footer><button className="button outline small" autoFocus disabled={busy} onClick={()=>setDetail(null)}>{t('取消')}</button>{detail.canDelete&&<button className="button danger-button small" disabled={busy} onClick={()=>void remove()}>{busy&&<LoadingRing size={14}/>} {t('确认删除')}</button>}</footer>
  </section></div>}
 </section>;
}
