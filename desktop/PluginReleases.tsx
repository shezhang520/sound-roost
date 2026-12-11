import {useEffect,useRef,useState} from 'react';
import {Bot,FolderOpen,ShieldCheck,Upload} from 'lucide-react';
import {tr as t} from '../lib/language.mjs';
import {readRobotFolderFiles,selectedRobotFiles} from '../app/components/robot-folder-files';
import {LoadingRing} from '../app/components/LoadingRing';

type Release={id:string,name:string,version:string};

export function PluginReleases({running,notify}:{running:boolean,notify:(message:string,error?:boolean)=>void}){
 const [releases,setReleases]=useState<Release[]>([]),[notes,setNotes]=useState(''),[busy,setBusy]=useState(false);
 const [candidate,setCandidate]=useState<(Awaited<ReturnType<typeof readRobotFolderFiles>> & {id:string,version:string,sha256:string})|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const api=()=>window.tongpin as any;
 async function load(){setReleases((await api().serverPluginReleases()).releases)}
 useEffect(()=>{void load().catch(e=>notify(e.message,true))},[]);
 async function choose(files:FileList|null){
  if(!files?.length)return;
  setBusy(true);setCandidate(null);
  try{
   const selected=await readRobotFolderFiles(selectedRobotFiles(files)),meta=JSON.parse(selected.text);
   if(meta.format!=='tongpin-plugin-v2')throw Error(t('请选择包含 manifest.json 的插件文件夹'));
   const inspection=await api().robotsInspect({package:selected.text,service:selected.service?.metadata});
   setCandidate({...selected,id:meta.id,version:meta.version,sha256:inspection.sha256});
  }catch(e){notify((e as Error).message,true)}finally{setBusy(false)}
 }
 async function publish(){
  if(!candidate||busy||!running)return;
  setBusy(true);
  try{
   const {text,sha256,service}=candidate;
   const staged=service?.archive?await api().robotsStageService(service.archive,service.metadata):undefined;
   await api().serverPluginPublish({package:JSON.parse(text),expectedSha:sha256,serviceTicket:staged?.ticket,service:staged?undefined:service?.metadata,notes});
   setCandidate(null);setNotes('');await load();notify(t('机器人插件更新已发布'));
  }catch(e){notify((e as Error).message,true)}finally{setBusy(false)}
 }
 return <section className="card constrained server-plugin-releases">
  <div className="section-head"><span className="section-icon"><Bot size={21}/></span><div><h2>{t('发布机器人插件更新')}</h2><p>{t('已安装该插件的客户端可以在机器人库检查更新。')}</p></div></div>
  {!running&&<p className="help">{t('启用主服务后即可发布机器人插件更新。')}</p>}
  <input ref={input} type="file" multiple {...{webkitdirectory:''}} hidden onChange={event=>{void choose(event.target.files);event.target.value=''}}/>
  <div className="actions"><button className="btn" type="button" disabled={busy||!running} onClick={()=>input.current?.click()}><FolderOpen size={17}/>{t('选择插件文件夹')}</button>
  {candidate&&<span className="pill"><ShieldCheck size={14}/>{candidate.name} · v{candidate.version}</span>}</div>
  {candidate&&<form onSubmit={event=>{event.preventDefault();void publish()}}><label className="field"><span>{t('更新说明')}</span><textarea rows={3} maxLength={1500} value={notes} onChange={event=>setNotes(event.target.value)} disabled={busy}/></label>
   <div className="actions"><button className="btn primary" disabled={busy||!running}>{busy?<LoadingRing size={16}/>:<Upload size={16}/>} {t('发布插件更新')}</button></div></form>}
  {busy&&!candidate&&<p className="help" role="status"><LoadingRing size={14}/> {t('正在读取并检查插件…')}</p>}
  {!!releases.length&&<div className="list">{releases.map(release=><div className="list-row" key={release.id}><Bot size={18}/><div><strong>{release.name}</strong><small>{release.id}</small></div><span className="pill">v{release.version}</span></div>)}</div>}
 </section>;
}
