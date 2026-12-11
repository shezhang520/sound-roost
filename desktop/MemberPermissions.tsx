import {useEffect,useRef,useState} from 'react';
import {Bot,Check,ChevronRight,Crown,FolderLock,LockKeyhole,RefreshCw,Save,Search,ShieldCheck,SlidersHorizontal,UserMinus,UserRound,Users} from 'lucide-react';
import {tr as t} from '../lib/language.mjs';
import {LoadingRing} from '../app/components/LoadingRing';

type Role='owner'|'admin'|'member';
type PermissionMember={user_id:string,name:string,role:Role,seen:number|null,banned?:boolean,permissions:Record<string,boolean>};
type Draft={role:'admin'|'member',permissions:PermissionMember['permissions']};
type PermissionData={capabilities:Record<string,string>,members:PermissionMember[],memberCapabilities?:string[],defaults?:Record<Draft['role'],Draft['permissions']>};
const roleNames={owner:'房主',admin:'管理员',member:'成员'};
const capabilities=[
 {label:'频道与分组',icon:FolderLock,keys:['roomEdit','announcementManage','kick']},
 {label:'设备与内容',icon:SlidersHorizontal,keys:['moderate','historyClear','fileManage']},
 {label:'机器人与插件',icon:Bot,keys:['musicRequest','musicControl','musicConsole','musicLogin','robotManage']},
];
const descriptions:Record<string,string>={
 roomEdit:'可编辑频道资料，管理分组和进入规则。',
 announcementManage:'可发布、编辑和删除公告。',
 musicConsole:'在客户端机器人库打开，无需额外端口。',
 musicLogin:'可修改频道插件的私密配置。',
};
const normalCapabilities=['musicRequest','musicControl','musicConsole','musicLogin'];

export function MemberPermissions({room,onError,onRemoved}:{room:string,onError:(s:string)=>void,onRemoved:()=>void}){
 const [data,setData]=useState<PermissionData|null>(null),[user,setUser]=useState(''),[draft,setDraft]=useState<Draft|null>(null);
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<'all'|Role>('all'),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);
 const [confirmRemoval,setConfirmRemoval]=useState(false);
 const serial=useRef(0),saving=useRef(false),report=useRef(onError);report.current=onError;
 const rpc=()=>window.tongpin as any;
 async function load(){
  if(saving.current)return;
  const token=++serial.current;setLoading(true);
  try{const result=await rpc().serverPermissions({room});if(token===serial.current)setData(result)}
  catch(e){if(token===serial.current)report.current((e as Error).message)}
  finally{if(token===serial.current)setLoading(false)}
 }
 useEffect(()=>{void load();return()=>{serial.current++}},[room]);
 const members=data?.members||[],selected=members.find(member=>member.user_id===user);
 const results=members.filter(member=>(filter==='all'||member.role===filter)&&member.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 const counts=members.reduce((count,member)=>{count[member.role]++;return count},{owner:0,admin:0,member:0});
 const dirty=!!selected&&!!draft&&(draft.role!==selected.role||Object.keys(draft.permissions).some(key=>draft.permissions[key]!==selected.permissions[key]));
 const effective=(key:string)=>draft?.role==='admin'||(data?.memberCapabilities||normalCapabilities).includes(key);
 const select=(member:PermissionMember)=>{
  setUser(member.user_id);setSaved(false);setConfirmRemoval(false);
  setDraft(member.role==='owner'||member.banned?null:{role:member.role,permissions:{...member.permissions}});
 };
 async function save(){
  if(saving.current||!dirty||!draft||!selected||selected.banned)return;
  const token=++serial.current;saving.current=true;setBusy(true);setLoading(false);
  try{
   const result:PermissionData=await rpc().serverPermissionsSave({room,user,...draft});
   if(token!==serial.current)return;
   setData(result);
   const member=result.members.find(person=>person.user_id===user);
   setDraft(member&&member.role!=='owner'?{role:member.role,permissions:{...member.permissions}}:null);setSaved(true);
  }catch(e){if(token===serial.current)report.current((e as Error).message)}
  finally{saving.current=false;if(token===serial.current)setBusy(false)}
 }
 async function remove(){
  if(saving.current||!confirmRemoval||!selected||selected.role==='owner')return;
  const token=++serial.current;
  saving.current=true;setBusy(true);setLoading(false);
  try{
   await rpc().serverKick({room,user:selected.user_id});
   if(token!==serial.current)return;
   setData(value=>value?{...value,members:value.members.filter(member=>member.user_id!==selected.user_id)}:value);
   setUser('');setDraft(null);setConfirmRemoval(false);onRemoved();
  }catch(e){if(token===serial.current)report.current((e as Error).message)}
  finally{saving.current=false;if(token===serial.current)setBusy(false)}
 }
 return <section className="card member-permission-card">
  <header className="card-heading"><span className="section-icon"><ShieldCheck size={22}/></span><div><h2>{t('成员权限')}</h2><p>{t('选择一位成员，为这个频道分配权限。离线成员也可以设置。')}</p></div><button className="btn" disabled={loading||busy} onClick={()=>void load()}>{loading?<LoadingRing size={15}/>:<RefreshCw size={16}/>} {t('刷新')}</button></header>
  <div className="permission-layout">
   <aside className="permission-chooser">
    <label className="search"><Search size={16}/><input aria-label={t('搜索成员')} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('搜索成员')}/></label>
    <div className="member-permission-filters" role="group" aria-label={t('按频道身份筛选')}>
     <button aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>{t('全部')} <span>{members.length}</span></button>
     {(['admin','member'] as const).map(role=><button key={role} aria-pressed={filter===role} onClick={()=>setFilter(role)}>{t(roleNames[role])} <span>{counts[role]}</span></button>)}
    </div>
    <div className="permission-people">{results.map(member=><button key={member.user_id} className={user===member.user_id?'active':''} aria-pressed={user===member.user_id} disabled={busy} onClick={()=>select(member)}>
     <span className="avatar">{Array.from(member.name)[0]||'?'}</span><div><strong>{member.name}</strong><small>{t(roleNames[member.role])} · {t(member.banned?'已封禁':(member.seen||0)>Date.now()-65000?'在线':'离线')}</small></div><ChevronRight size={14}/>
    </button>)}{!results.length&&<p className="help">{t(loading?'正在加载…':'没有匹配的结果')}</p>}</div>
   </aside>
   <div className="permission-editor">{selected?<>
    <div className="permission-profile"><span className="avatar">{Array.from(selected.name)[0]||'?'}</span><div><h3>{selected.name}</h3><small>{t(roleNames[selected.role])}</small></div>{selected.role==='owner'?<Crown size={20}/>:<button className="btn danger" disabled={busy} onClick={()=>setConfirmRemoval(value=>!value)}><UserMinus size={16}/>{t('移出频道')}</button>}</div>
    {confirmRemoval&&selected.role!=='owner'&&<section className="permission-removal" aria-label={t('移出成员？')}>
     <strong>{t('移出 {0}？',selected.name)}</strong><p>{t('成员会从频道列表移除，1 分钟后可通过有效邀请码重新加入。')}</p>
     <div className="actions"><button className="btn" disabled={busy} onClick={()=>setConfirmRemoval(false)}>{t('取消')}</button><button className="btn danger" disabled={busy} onClick={()=>void remove()}>{busy&&<LoadingRing size={15}/>} {t('确认移出')}</button></div>
    </section>}
    {selected.role==='owner'?<p className="note">{t('服务器房主保留全部权限。')}</p>:selected.banned?<p className="note">{t('成员已封禁。解除封禁后可以编辑权限。')}</p>:draft&&<>
     <section className="permission-identity">
      <header><div><h4>{t('频道身份')}</h4><p>{t('身份决定可以授予哪些权限。')}</p></div>{data?.defaults&&<button className="btn" disabled={busy} onClick={()=>{setDraft({...draft,permissions:{...data.defaults![draft.role]}});setSaved(false)}}><RefreshCw size={14}/>{t('套用身份默认权限')}</button>}</header>
      <div className="permission-role-buttons" role="group" aria-label={t('频道身份')}>{([{role:'member',Icon:UserRound},{role:'admin',Icon:ShieldCheck}] as const).map(({role,Icon})=><button key={role} disabled={busy} aria-pressed={draft.role===role} onClick={()=>{setDraft({...draft,role});setSaved(false)}}><Icon size={17}/>{t(roleNames[role])}{draft.role===role&&<Check size={14}/>}</button>)}</div>
     </section>
     {capabilities.map(({label,icon:Icon,keys})=><section key={label} className="permission-capability">
      <header><Icon size={17}/><h4>{t(label)}</h4><small>{t('{0} 项开启',keys.filter(key=>effective(key)&&draft.permissions[key]).length)}</small></header>
      <div className="permission-switches">{keys.map(key=>{
       const allowed=effective(key),checked=allowed&&!!draft.permissions[key];
       if(!data?.capabilities[key])return null;
       return <label key={key} className={!allowed?'is-locked':undefined}><span><strong>{t(data.capabilities[key])}</strong>{!allowed?<small><LockKeyhole size={11}/>{t('此权限仅适用于管理员')}</small>:descriptions[key]&&<small>{t(descriptions[key])}</small>}</span>
        <input className="access-switch" type="checkbox" aria-label={t(data.capabilities[key])} disabled={busy||!allowed} checked={checked} onChange={e=>{setDraft({...draft,permissions:{...draft.permissions,[key]:e.target.checked}});setSaved(false)}}/>
       </label>;
      })}</div>
     </section>)}
     <footer className="permission-save"><span role="status">{dirty?t('有未保存的修改'):saved?t('权限已保存'):''}</span>{dirty&&<button className="btn" disabled={busy} onClick={()=>select(selected)}>{t('撤销修改')}</button>}<button className="btn primary" disabled={busy||!dirty} onClick={()=>void save()}>{busy?<LoadingRing size={15}/>:<Save size={16}/>} {t('保存权限')}</button></footer>
    </>}
   </>:<div className="empty"><Users size={32}/><p>{t('选择一位成员，配置可使用的功能。')}</p></div>}</div>
  </div>
 </section>;
}
