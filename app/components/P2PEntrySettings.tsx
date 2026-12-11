'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {Activity,BookOpen,Check,Circle,Copy,ExternalLink,Network,Plus,Trash2} from 'lucide-react';
import {tr as lt} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';
import {p2pEndpoint,p2pHTTPPort,p2pProviders,p2pTCPPort} from '../../lib/p2p-providers.mjs';
import {P2PDiagnostic,useP2PCheck,type P2PDraftLine,type P2PProvider} from './P2PLines';
import '../p2p-settings.css';

type Draft={entries:P2PDraftLine[];activeId:string;bridgePort:number};
const newLine=():P2PDraftLine=>({id:crypto.randomUUID(),name:'',provider:'cloudflare',endpoint:'',transport:'tunnel'});

function ProviderGuide({line,target}:{line:P2PDraftLine;target:string}){
 const cloud=line.provider==='cloudflare';
 const frp=line.provider==='chmlfrp'||line.provider==='sakurafrp';
 return <details className="p2p-guide" key={line.provider+line.transport}>
  <summary><BookOpen size={16}/>{lt(cloud?'简要步骤':'配置教程')}</summary>
  {cloud?<><ol>
   <li>{lt('将自己的域名添加到 Cloudflare，按控制台提示完成 DNS 托管。准备一个固定子域名，例如 voice.example.com。')}</li>
   <li>{lt('打开 Cloudflare 控制台，在 Networking → Tunnels 创建一个 Cloudflared 隧道，为它取名。选择房主电脑的系统，安装官方 cloudflared 并执行控制台给出的命令。Windows 安装为服务时，以管理员身份运行该命令。')}</li>
   <li>{lt('打开隧道的 Routes，选择 Add route → Published application。路径留空，源站填写界面显示的 HTTP 本机地址。')}&nbsp;<code>{target}</code></li>
   <li>{lt('连接器在线后回到声栖，把固定子域名粘贴到入口地址，点「检测线路」，然后保存。以后保持连接器运行即可在开房时选择这条线路。')}</li>
  </ol><p>{lt('无需域名的 Quick Tunnel 适合临时开发测试。重启临时隧道会改变地址，需要更新线路和邀请码。')}</p>
  <div className="p2p-guide-links"><a href="https://one.dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare One <ExternalLink size={13}/></a>
  <a href="https://developers.cloudflare.com/tunnel/get-started/" target="_blank" rel="noreferrer">{lt('官方步骤')} <ExternalLink size={13}/></a>
  <a href="https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/" target="_blank" rel="noreferrer">Quick Tunnel <ExternalLink size={13}/></a></div></>:
  frp?<><ol>
   <li>{lt('进入服务商面板，按要求准备账号，并在房主电脑安装它的启动器或 frpc。')}</li>
   <li>{lt('选择节点并创建 TCP 隧道。把下面的本机地址和端口填入隧道的本地目标，保持原样 TCP 透传。')}&nbsp;<code>{target}</code></li>
   <li>{lt('启动隧道，将面板或日志显示的公网连接地址（主机:远程端口）填入声栖，检测后保存。')}</li>
  </ol><div className="p2p-guide-links">
   {line.provider==='chmlfrp'?<><a href="https://panel.chmlfrp.net/" target="_blank" rel="noreferrer">{lt('ChmlFrp 面板')} <ExternalLink size={13}/></a><a href="https://docs.chmlfrp.net/docs/use/mapping.html" target="_blank" rel="noreferrer">{lt('官方步骤')} <ExternalLink size={13}/></a></>:<><a href="https://www.natfrp.com/" target="_blank" rel="noreferrer">{lt('SakuraFrp 面板')} <ExternalLink size={13}/></a><a href="https://doc.natfrp.com/launcher/usage.html" target="_blank" rel="noreferrer">{lt('官方步骤')} <ExternalLink size={13}/></a></>}
  </div></>:<ol>
   <li>{lt(line.transport==='tunnel'?'将 HTTPS 域名配置到下面的 HTTP 源站地址，保持 /tongpin-connect 的 WebSocket 升级可用。':'将在用的内网穿透服务的外部端口原样转发到下面的本机 TCP 地址。')}&nbsp;<code>{target}</code></li>
   <li>{lt('在声栖输入第三方给出的公网入口，启动入口后检测并保存。')}</li>
  </ol>}
 </details>;
}

export function P2PEntrySettings({port,onDone}:{port:number;onDone:()=>void}){
 const [value,setValue]=useState<Draft|null>(null),[editing,setEditing]=useState('');
 const [action,setAction]=useState<'save'|'origin'|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const busy=action!==null;
 const [readyAt,setReadyAt]=useState(''),[copied,setCopied]=useState(false);
 const diagnostic=useP2PCheck();
 useEffect(()=>{
  let active=true;
  void window.tongpin!.p2pEntryInfo().then(result=>{
   if(!active)return;
   const entries:P2PDraftLine[]=result.entries.map(line=>({...line,endpoint:p2pEndpoint(line)}));
   if(!entries.length)entries.push(newLine());
   const activeId=result.activeId||entries[0].id;
   setValue({entries,activeId,bridgePort:result.bridgePort??p2pHTTPPort});setEditing(activeId);
  }).catch((reason:Error)=>{if(active)setError(reason.message)});
  return()=>{active=false};
 },[reload]);
 function resetResult(){setError('');setReadyAt('');setCopied(false);diagnostic.clear()}
 const line=value?.entries.find(item=>item.id===editing);
 const tunnel=line?.transport==='tunnel';
 const target=tunnel?'http://127.0.0.1:'+(value?.bridgePort??p2pHTTPPort):'127.0.0.1:'+(line?.origin==='host'?port:p2pTCPPort);
 const quick=!!(tunnel&&/(?:^|[./])[^./: ]+\.trycloudflare\.com\.?(?::\d+)?\/?$/i.test(line.endpoint.trim()));
 function change(patch:Partial<P2PDraftLine>){
  if(!line||!value)return;
  resetResult();
  setValue({...value,entries:value.entries.map(item=>item.id===line.id?{...item,...patch}:item)});
 }
 function select(id:string){resetResult();setEditing(id)}
 function add(){
  if(!value||value.entries.length>=12)return;
  const draft=newLine();resetResult();setEditing(draft.id);
  setValue({...value,entries:[...value.entries,draft],activeId:value.activeId||draft.id});
 }
 function remove(){
  if(!value||!line)return;
  const entries=value.entries.filter(item=>item.id!==line.id);
  const activeId=line.id===value.activeId?entries[0]?.id||'':value.activeId;
  resetResult();setValue({...value,entries,activeId});setEditing(activeId);
 }
 async function save(event:FormEvent){
  event.preventDefault();if(!value||busy)return;
  setAction('save');setError('');
  try{await window.tongpin!.p2pEntryConfigure(value);onDone()}
  catch(reason){setError((reason as Error).message)}finally{setAction(null)}
 }
 async function startOrigin(){
  if(!line)return;
  setAction('origin');setError('');
  try{await window.tongpin!.p2pOpenOrigin({transport:line.transport,origin:line.origin});setReadyAt(target)}
  catch(reason){setError((reason as Error).message)}finally{setAction(null)}
 }
 async function copyTarget(){
  try{await navigator.clipboard.writeText(target);setCopied(true)}catch(reason){setError((reason as Error).message)}
 }
 return <div className="p2p-settings">
  <header className="p2p-settings-header">
   <span className="p2p-settings-mark" aria-hidden><Network size={21}/></span>
   <div><h2 id="modal-title">{lt('P2P 线路设置')}</h2><p>{lt('保存服务商的公网入口，开房时选择。')}</p></div>
  </header>
  {!value?<div className="p2p-settings-loading">
   {error?<><p role="alert" className="port-error">{lt(error)}</p><button type="button" className="button outline" onClick={()=>{setError('');setReload(count=>count+1)}}>{lt('重试')}</button></>:<p role="status">{lt('正在读取 P2P 线路…')}</p>}
  </div>:
   <form className="p2p-editor-form" onSubmit={save}>
    <div className="p2p-settings-scroll">
     <fieldset disabled={busy||diagnostic.check.pending} className="p2p-editor-layout">
      <section className="p2p-rail" aria-label={lt('线路列表')}>
       <div className="p2p-rail-heading">
        <strong>{lt('线路列表')}</strong>
        <button type="button" className="icon-btn" disabled={value.entries.length>=12} title={lt('添加线路')} aria-label={lt('添加线路')} onClick={add}><Plus size={17}/></button>
       </div>
       {value.entries.length>0&&<>
        <div className="p2p-route-list">
         {value.entries.map(item=><button type="button" key={item.id} className="p2p-route-row" aria-pressed={editing===item.id} onClick={()=>select(item.id)}>
          <Network size={15} aria-hidden/><span><strong>{item.name||lt(p2pProviders[item.provider].name)}</strong>
           <small>{item.endpoint||lt('未填写公网入口')}</small></span>
          {item.id===value.activeId&&<Check size={13} className="p2p-route-default" aria-label={lt('默认线路')}/>}
         </button>)}
        </div>
        <select className="p2p-route-select" aria-label={lt('线路列表')} value={editing} onChange={event=>select(event.target.value)}>
         {value.entries.map(item=><option key={item.id} value={item.id}>{item.name||lt(p2pProviders[item.provider].name)}{item.id===value.activeId?' · '+lt('默认线路'):''}</option>)}
        </select>
       </>}
      </section>
      {line?<div className="p2p-editor">
       <div className="p2p-edit-fields">
        <label>{lt('服务商')}<select value={line.provider} onChange={event=>{
         const provider=event.target.value as P2PProvider,preset=p2pProviders[provider];
         change({provider,transport:('transport' in preset?preset.transport:line.transport) as P2PDraftLine['transport'],origin:'relay',testOnly:false});
        }}>{Object.entries(p2pProviders).map(([key,provider])=><option key={key} value={key}>{lt(provider.name)}</option>)}</select></label>
        <label>{lt('线路名称')}<small>{lt('选填')}</small><input maxLength={40} placeholder={lt(p2pProviders[line.provider].name)} value={line.name} onChange={event=>change({name:event.target.value})}/></label>
        {line.provider==='custom'&&<label className="p2p-edit-wide">{lt('接入方式')}<select value={line.transport} onChange={event=>change({transport:event.target.value as P2PDraftLine['transport'],origin:'relay',testOnly:false})}>
         <option value="tunnel">{lt('HTTPS WebSocket')}</option><option value="tcp">{lt('第三方 TCP 隧道')}</option>
        </select></label>}
        <label className="p2p-edit-wide">{lt('公网入口')}<input required maxLength={270} placeholder={tunnel?'voice.example.com':'node.example.com:25312'} value={line.endpoint} onChange={event=>change({endpoint:event.target.value,testOnly:false})}/></label>
        {quick&&<label className="p2p-edit-wide p2p-check-label"><input type="checkbox" required checked={line.testOnly===true} onChange={event=>change({testOnly:event.target.checked})}/>{lt('此 Quick Tunnel 仅用于临时开发测试')}</label>}
       </div>
       <section className="p2p-local-origin" aria-label={lt('本机入口')}>
        <div>
         <div className="p2p-local-title"><strong>{lt('本机入口')}</strong><small>{lt(tunnel?'HTTP 源站':'TCP 目标')}</small></div>
         <div className="p2p-local-address"><code>{target}</code><button type="button" className="icon-btn" aria-label={lt('复制本机入口')} title={lt('复制本机入口')} onClick={()=>void copyTarget()}>{copied?<Check size={15}/>:<Copy size={15}/>}</button></div>
        </div>
        <button type="button" className="button outline p2p-start-origin" onClick={()=>void startOrigin()} disabled={readyAt===target}>{action==='origin'?<LoadingRing size={15}/>:readyAt===target&&<Check size={15}/>} {lt(readyAt===target?'本机入口已启动':'启动本机入口')}</button>
        {line.origin==='host'&&!tunnel&&<small className="p2p-legacy-note">{lt('这条旧线路继续使用原有的本机监听地址。')}</small>}
       </section>
       {line.provider==='cloudflare'&&<a className="p2p-illustrated-guide" href="/guides/cloudflare-p2p.html" target="_blank" rel="noreferrer">
        <BookOpen size={19} aria-hidden/><span><strong>{lt('Cloudflare 图文教程')}</strong><small>{lt('固定域名、Windows 安装与常见报错')}</small></span><ExternalLink size={16} aria-hidden/>
       </a>}
       <ProviderGuide line={line} target={target}/>
       <div className="p2p-edit-actions">
        {line.id===value.activeId?<span className="p2p-default-button"><Check size={15}/>{lt('默认线路')}</span>:
         <button type="button" className="p2p-default-button" onClick={()=>setValue({...value,activeId:line.id})}><Circle size={14}/>{lt('设为默认线路')}</button>}
        <button className="icon-btn p2p-delete-line" type="button" title={lt('删除线路')} aria-label={lt('删除线路')} onClick={remove}><Trash2 size={16}/></button>
       </div>
       <P2PDiagnostic check={diagnostic.check}/>
      </div>:<div className="p2p-editor-empty"><p>{lt('还没有保存 P2P 线路。')}</p></div>}
     </fieldset>
     {error&&<p role="alert" className="port-error p2p-save-error">{lt(error)}</p>}
    </div>
    <footer className="p2p-settings-footer">
     <button type="button" className="button outline" disabled={busy||diagnostic.check.pending||!line?.endpoint.trim()||quick&&!line.testOnly} onClick={()=>line&&void diagnostic.test({line})}><Activity size={16}/>{lt('检测线路')}</button>
     <button className="button" type="submit" disabled={busy||diagnostic.check.pending} aria-busy={action==='save'}>{action==='save'?<LoadingRing size={16}/>:<Check size={16}/>} {lt('保存线路')}</button>
    </footer>
   </form>}
 </div>;
}
