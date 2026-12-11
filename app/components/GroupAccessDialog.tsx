'use client';
import {useEffect,useRef,useState} from 'react';
import {Check,ChevronDown,Clock3,Crown,LockKeyhole,RefreshCw,Save,Search,ShieldCheck,UserRound,Users,X} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';

const filters=[['all','全部'],['pending','等待审批'],['approved','已授权'],['denied','已拒绝']] as const;
type Filter=typeof filters[number][0];
type AccessMember={id:string,name:string,role:string,state:Exclude<Filter,'all'>|null};
export type GroupAccess={roles:number,requestable?:boolean,members:AccessMember[],next:number|null,counts?:Record<Filter,number>};
type Props={name:string,load:(action:string,values?:object)=>Promise<GroupAccess>,onClose:()=>void};
const roleCards=[{bit:1,label:'管理员',icon:ShieldCheck},{bit:2,label:'成员',icon:Users}];
const stateLabels={approved:'已单独批准',pending:'等待审批',denied:'申请已拒绝'};

export function GroupAccessDialog({name,load,onClose}:Props){
 const [data,setData]=useState<GroupAccess|null>(null),[draft,setDraft]=useState<{roles:number,requestable:boolean}|null>(null);
 const [search,setSearch]=useState(''),[filter,setFilter]=useState<Filter>('all');
 const [busy,setBusy]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState(''),[note,setNote]=useState('');
 const latest=useRef(load),serial=useRef(0);latest.current=load;
 const roles=draft?.roles??data?.roles??0,requestable=draft?.requestable??!!data?.requestable;
 const dirty=!!data&&(roles!==data.roles||requestable!==!!data.requestable);
 async function refresh(offset=0){
  const attempt=++serial.current;setLoading(true);
  try{
   const result=await latest.current('access-list',{search,filter,offset});
   if(attempt!==serial.current)return;
   setData(previous=>offset&&previous?{...result,members:[...new Map([...previous.members,...result.members].map(member=>[member.id,member])).values()]}:result);
   setError('');
  }catch(e){if(attempt===serial.current)setError(t((e as Error).message))}
  finally{if(attempt===serial.current)setLoading(false)}
 }
 useEffect(()=>{
  setLoading(true);
  const timer=setTimeout(()=>void refresh(),search?180:0);
  return()=>{serial.current++;clearTimeout(timer)};
 },[search,filter]);
 async function apply(action:'permissions'|'access',values:object,key:string){
  if(busy)return;
  const attempt=++serial.current;setBusy(key);setError('');setNote('');
  try{
   const result=await latest.current(action,{...values,search,filter});
   if(attempt!==serial.current)return;
   setData(result);
   if(action==='permissions')setDraft(null);
   setNote(t(action==='permissions'?'分组权限已保存':'成员授权已更新'));
  }catch(e){if(attempt===serial.current)setError(t((e as Error).message))}
  finally{if(attempt===serial.current){setBusy('');setLoading(false)}}
 }
 return <div className="workspace-dialog-backdrop" onContextMenu={e=>e.stopPropagation()} onMouseDown={e=>{if(!busy&&e.target===e.currentTarget)onClose()}}>
  <section className="workspace-dialog group-access-dialog" role="dialog" aria-modal="true" aria-label={t('分组权限')} onKeyDown={e=>{if(!busy&&e.key==='Escape'){e.stopPropagation();onClose()}}}>
   <header className="workspace-dialog-header access-dialog-heading">
    <span className="access-title-icon"><LockKeyhole size={22}/></span><div><small>{name}</small><h2>{t('分组权限')}</h2></div>
    <button className="icon-btn" aria-label={t('关闭')} disabled={!!busy} onClick={onClose}><X size={18}/></button>
   </header>
   <section className="access-panel">
    <div className="access-panel-heading"><ShieldCheck size={18}/><div><h3>{t('哪些身份可以直接进入')}</h3><p>{t('需要授权的成员只有在开放申请时才能看到分组。')}</p></div></div>
    <div className="group-access-roles">
     <div className="access-role-card allowed"><span className="access-role-icon"><Crown size={17}/></span><strong>{t('房主')}</strong><small><Check size={12}/>{t('始终可进入')}</small></div>
     {roleCards.map(({bit,label,icon:Icon})=>{
      const allowed=!!(roles&bit);
      return <label key={bit} className={'access-role-card'+(allowed?' allowed':'')}>
       <span className="access-role-icon"><Icon size={17}/></span><strong>{t(label)}</strong><small>{t(allowed?'直接进入':'需要授权')}</small>
       <input className="access-switch" type="checkbox" aria-label={t(label)} checked={allowed} disabled={!!busy||!data} onChange={e=>{setNote('');setDraft({roles:e.target.checked?roles|bit:roles&~bit,requestable})}}/>
      </label>;
     })}
    </div>
    <label className="access-requests-row">
     <span><strong>{t('开放申请')}</strong><small>{t(roles===1&&!requestable?'管理员专用。普通成员看不到，也无法申请。':'没有直接进入权限的成员可以申请，获准后才能进入。')}</small></span>
     <input className="access-switch" type="checkbox" checked={requestable} disabled={!!busy||!data} aria-label={t('开放申请')} onChange={e=>{setNote('');setDraft({roles,requestable:e.target.checked})}}/>
    </label>
   </section>
   <section className="access-panel group-access-people">
    <div className="access-panel-heading"><UserRound size={18}/><div><h3>{t('成员申请与单独授权')}</h3><p>{t('单独授权只对这位成员生效。')}</p></div><button className="icon-btn" aria-label={t('刷新成员权限')} title={t('刷新成员权限')} disabled={loading||!!busy} onClick={()=>void refresh()}><RefreshCw size={16}/></button></div>
    <label className="workspace-search"><Search size={15}/><input aria-label={t('搜索频道成员')} placeholder={t('搜索频道成员')} disabled={!!busy} value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div className="access-filters" role="group" aria-label={t('筛选授权状态')}>{filters.map(([value,label])=><button type="button" key={value} aria-pressed={filter===value} disabled={!!busy} onClick={()=>setFilter(value)}>{t(label)}{data?.counts&&<span>{data.counts[value]}</span>}</button>)}</div>
    <div className="group-access-people-list" aria-busy={loading}>
     {data?.members.map(member=>{
      const role=member.role==='admin'?'管理员':'成员',byRole=!!(data.roles&(member.role==='admin'?1:2));
      const restricted=data.roles===1&&!data.requestable&&member.role!=='admin';
      return <div key={member.id} className={'access-person '+(member.state||'')}>
       <i className="access-person-avatar" aria-hidden="true">{Array.from(member.name)[0]||'?'}</i>
       <span className="access-person-name"><strong>{member.name}</strong><small>{t(role)}{byRole&&' · '+t('按身份可进入')}</small></span>
       {member.state&&<span className="access-person-state">{member.state==='pending'?<Clock3 size={12}/>:member.state==='approved'&&!restricted?<Check size={12}/>:<X size={12}/>} {t(restricted&&member.state==='approved'?'授权已暂停':stateLabels[member.state])}</span>}
       <div className="access-person-actions">
        {busy===member.id&&<LoadingRing size={14}/>}
        {member.state==='approved'?<button className="button small outline" disabled={!!busy||loading} onClick={()=>void apply('access',{user:member.id,decision:'revoke'},member.id)}>{t('撤销授权')}</button>:<>
         <button className={'button small'+(member.state==='pending'?'':' outline')} disabled={!!busy||loading||restricted} title={restricted?t('管理员专用。普通成员看不到，也无法申请。'):undefined} onClick={()=>void apply('access',{user:member.id,decision:'approve'},member.id)}>{t(member.state==='pending'?'批准进入':'添加授权')}</button>
         {member.state==='pending'&&<button className="button small outline" disabled={!!busy||loading} onClick={()=>void apply('access',{user:member.id,decision:'deny'},member.id)}>{t('拒绝')}</button>}
        </>}
       </div>
      </div>;
     })}
     {loading&&!data?.members.length?<p className="access-empty" role="status"><LoadingRing size={15}/> {t('正在加载…')}</p>:!data?.members.length&&<p className="access-empty">{t('没有匹配的结果')}</p>}
    </div>
    {data?.next!=null&&<button className="text-button access-more" disabled={!!busy||loading} onClick={()=>void refresh(data.next!)}><ChevronDown size={14}/>{t('加载更多成员')}</button>}
   </section>
   <footer className="access-footer">
    <div aria-live="polite">{error?<p role="alert">{error}</p>:<p className={dirty?'access-unsaved':''}>{dirty?t('有未保存的身份设置'):note}</p>}</div>
    <button className="button small outline" disabled={!!busy} onClick={onClose}>{t('完成')}</button>
    <button className="button small" disabled={!!busy||!dirty} onClick={()=>void apply('permissions',{roles,requestable,expectedRoles:data?.roles,expectedRequestable:data?.requestable},'roles')}>{busy==='roles'?<LoadingRing size={14}/>:<Save size={15}/>} {t('保存权限')}</button>
   </footer>
  </section>
 </div>;
}
