'use client';
import {pluginWebType,pluginWebBinary} from '../../lib/robot-web-files.mjs';
import {MANAGED_PLUGIN_STARTUP_MS,PLUGIN_STARTING_MESSAGE} from '../../lib/plugin-startup.mjs';
import {strToU8, zipSync} from 'fflate';
import {readRobotFolderFiles} from './robot-folder-files';
import {ServiceConsole,validServiceConsole,validPluginConsole} from './ServiceConsole';
import{RobotDeveloper}from'./RobotDeveloper';
import{RobotPermissions}from'./RobotPermissions';
import {tr as lt,getLanguage as uiLocale} from "../../lib/language.mjs";


import{RobotPrivateSettings}from'./RobotPrivateSettings';
import {useLanguage} from './LanguageSettings';
import {useEffect,useRef,useState} from 'react';import {Bot,Download,BookOpen,Upload,Trash2,RefreshCw,FolderOpen,Search,ShieldCheck,Music2,Plus,ArrowLeft,MoreHorizontal,Check,Layers,AlertCircle} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
async function nativeFolderProof(manifest: File) {
 const desktop=window as any;
 if(!desktop.__tongpinPluginFolders)return undefined;
 const webview=desktop.chrome?.webview;
 if(!webview?.postMessageWithAdditionalObjects)throw Error(lt('无法读取文件夹位置，请更新 WebView2 或使用选择文件夹'));
 const request=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  const finish=(proof?:unknown)=>{
   clearTimeout(timer);
   webview.removeEventListener('message',receive);
   if(proof)resolve(proof);else reject(Error(lt('无法读取文件夹位置，请使用选择文件夹')));
  };
  const receive=(event:MessageEvent)=>{if(event.data?.type==='tongpin-plugin-folder'&&event.data.request===request)finish(event.data.proof)};
  const timer=setTimeout(()=>finish(),3000);
  webview.addEventListener('message',receive);
  try{webview.postMessageWithAdditionalObjects({type:'tongpin-plugin-folder',request},[manifest])}catch{finish()}
 });
}

type ImportFolder={text:string,name:string,proof?:unknown,service?:{metadata:any,archive?:File}};
const serviceMetadata='service-package.json',serviceArchive='service-runtime.zip';
const consoleStartupWait=30000;
type PluginRelease={id:string,name:string,version:string,sha256:string,notes:string};
type PluginReview={ticket:string,release:PluginRelease,inspection:any,bytes:number,requiresReview?:boolean,running?:boolean};
type PluginUpdateProgress={id:string,phase:'preparing'|'downloading'|'installing',received:number,bytes:number};
function PluginProgress({value}:{value:PluginUpdateProgress}){
 const downloading=value.phase==='downloading'&&value.bytes>0&&value.received<value.bytes;
 const percent=downloading?Math.min(99,Math.floor(value.received*100/value.bytes)):undefined;
 const label=lt(downloading?'正在下载插件更新…':value.phase==='preparing'?'正在检查插件更新…':'正在校验并安装插件…');
 return <div className="robot-update-progress" role={percent===undefined?'status':undefined}>
  <div><span>{label}</span>{percent===undefined?<LoadingRing size={14}/>:<strong>{percent}%</strong>}</div>
  {percent!==undefined&&<progress max={100} value={percent} aria-label={label}/>}
 </div>;
}
type RobotGroup={id:string,name:string};
type RobotChannel={id:string,name:string,status?:string,defaultName?:string,groups?:RobotGroup[]};
type RobotTarget={channel:string,group:string};
const channelKey=(room:RobotChannel,remote=false)=>(remote?'remote:':'local:')+room.id;

export function RobotPanel({room,activeGroup='',remote=false,onError}:{room:RobotChannel|null,activeGroup?:string,remote?:boolean,onError:(message:string)=>void}){
 const[view,setView]=useState<'library'|'channel'>(room?'channel':'library'),[query,setQuery]=useState(''),[details,setDetails]=useState('');
 const[dragging,setDragging]=useState(false),[importStatus,setImportStatus]=useState<{phase:string,name?:string,message?:string}|null>(null);const dragDepth=useRef(0),reading=useRef(false);
 const[webPanel,setWebPanel]=useState<any>(null);const[developer,setDeveloper]=useState<any>(null);const[policy,setPolicy]=useState<any>(null);const[privatePlugin,setPrivatePlugin]=useState<any>(null);const language=useLanguage();
 const[openingConsole,setOpeningConsole]=useState('');
 const [updates,setUpdates]=useState<PluginRelease[]>([]),[updateReview,setUpdateReview]=useState<PluginReview|null>(null);
 const [updateStatus,setUpdateStatus]=useState(''),[checkingUpdates,setCheckingUpdates]=useState(false);
 const [updateProgress,setUpdateProgress]=useState<PluginUpdateProgress|null>(null);
 const updatesInFlight=useRef(false);
 const libraryRevision=useRef(0);
 const canUpdate=typeof window!=='undefined'&&typeof (window.tongpin as any)?.robotUpdates==='function'&&!(window as any).tongpinServer;
 async function checkUpdates(automatic=false){
  if(updatesInFlight.current||busy||updateReview)return;
  updatesInFlight.current=true;setCheckingUpdates(true);setUpdateStatus('');
  try{
   const value=await client().robotUpdates({action:'check',automatic});setUpdates(value.releases);
   if(!automatic)setUpdateStatus(lt(value.releases.length?'发现 {0} 个插件更新':'已安装的插件均无可用更新',value.releases.length));
  }catch(e){
   if(!automatic)setUpdateStatus((e as Error).message);
  }finally{updatesInFlight.current=false;setCheckingUpdates(false)}
 }
 useEffect(()=>{if(canUpdate)void checkUpdates(true)},[canUpdate]);
 async function updateAction(action:'prepare'|'ignore',release:PluginRelease){
  if(busy||updatesInFlight.current)return;
  setBusy(true);setUpdateReview(null);setUpdateStatus('');
  if(action==='prepare')setUpdateProgress({id:release.id,phase:'preparing',received:0,bytes:0});
  try{
   const value=await client().robotUpdates({action,id:release.id,sha256:release.sha256});
   if(action==='prepare'){
    if(value.requiresReview!==false||value.running)setUpdateReview(value);
    else await applyUpdate(value);
   }
   else{setUpdates(items=>items.filter(item=>item.id!==release.id));setUpdateStatus(lt('已忽略这个版本'))}
  }catch(e){setUpdateStatus((e as Error).message);onError((e as Error).message)}finally{setUpdateProgress(null);setBusy(false)}
 }
 async function applyUpdate(review:PluginReview){
  const id=review.release.id;
  setUpdateProgress({id,phase:review.bytes?'downloading':'installing',received:0,bytes:review.bytes});
  let done=false,polling=false;
  const poll=async()=>{
   if(polling||done)return;
   polling=true;
   try{
    const value=await client().robotUpdates({action:'progress',ticket:review.ticket});
    if(!done&&value.progress)setUpdateProgress({id,...value.progress});
   }catch{}finally{polling=false}
  };
  const timer=setInterval(()=>void poll(),180);
  try{
   const value=await client().robotUpdates({action:'apply',ticket:review.ticket,stopRunning:review.running===true});
   libraryRevision.current++;
   setUpdates(items=>items.filter(item=>item.id!==id));
   setData((old:any)=>old?{...old,library:old.library.map((item:any)=>item.id===id?{...item,version:value.version}:item)}:old);
   setUpdateStatus(lt('插件已更新至 v{0}',value.version));
   await refresh().catch(()=>{});
  }finally{done=true;clearInterval(timer)}
 }
 async function installUpdate(review:PluginReview){
  if(busy)return;
  setBusy(true);setUpdateReview(null);setUpdateStatus('');
  try{
   await applyUpdate(review);
  }catch(e){setUpdateStatus((e as Error).message);onError((e as Error).message)}finally{setUpdateProgress(null);setBusy(false)}
 }
 const currentChannel=room?channelKey(room,remote):'';
 const[data,setData]=useState<any>(null),[pending,setPending]=useState<(ImportFolder&{inspection:any})|null>(null),[folderPath,setFolderPath]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(''),[selected,setSelected]=useState<RobotTarget>({channel:currentChannel,group:activeGroup}),[guide,setGuide]=useState<string|null>(null);
 const folderInput=useRef<HTMLInputElement>(null),active=useRef(0),pick=useRef(selected);
 const current=useRef({room,remote});current.current={room,remote};
 const client=()=>window.tongpin as any;
 function channels(local:RobotChannel[]){
  const {room,remote}=current.current;
  const available=local.map(r=>({...r,key:channelKey(r),remote:false}));
  if(room&&(remote||!local.some(r=>r.id===room.id)))available.push({...room,key:channelKey(room,remote),remote});
  return available;
 }
 function choose(value:RobotTarget){pick.current=value;setSelected(value);setData((old:any)=>old?{...old,attached:[],canManage:false,error:''}:old)}
 function target(){
  const {channel,group}=pick.current;
  return channel?{room:group||channel.slice(channel.indexOf(':')+1),...(channel.startsWith('local:')?{scope:'local'}:{})}:{};
 }
 async function refresh(){
  const epoch=active.current,choice=pick.current,revision=libraryRevision.current,base=await client().robotsList({});
  if(epoch!==active.current||choice!==pick.current||revision!==libraryRevision.current)return;
  const available=channels(base.rooms||[]),channel=available.find(r=>r.key===choice.channel);
  if(!channel){
   const next=available.find(r=>r.key===currentChannel)||available[0];
   if(choice.channel!==(next?.key||''))choose({channel:next?.key||'',group:''});
   setData(base);return;
  }
  if(choice.group&&!channel.groups?.some(group=>group.id===choice.group)){
   choose({channel:channel.key,group:''});setData(base);return;
  }
  const detail=await client().robotsList(target());
  if(epoch===active.current&&choice===pick.current&&revision===libraryRevision.current)setData(detail);
 }
 useEffect(()=>{if(guide!==null)void client().robotsDocs().then((value:any)=>setGuide(value.text)).catch((error:Error)=>onError(error.message))},[language]);
 useEffect(()=>{active.current++;void refresh().catch(e=>onError(e.message));const timer=setInterval(()=>{if(!document.hidden)void refresh().catch(()=>{})},view==='library'?6500:3000);return()=>{active.current++;clearInterval(timer)}},[selected,currentChannel,view]);
 async function run(fn:()=>Promise<any>){if(busy)return;setBusy(true);try{await fn();await refresh()}catch(e){onError((e as Error).message)}finally{setBusy(false)}}
 async function openConsole(id:string){
  if(busy)return;
  const bridge=client(),selectedTarget={...target(),id},epoch=active.current,started=Date.now();
  setOpeningConsole(id);
  setBusy(true);
  try{
   while(epoch===active.current){
    let result;
    try{result=await bridge.robotsPanel(selectedTarget)}
    catch(error){
     const message=(error as Error).message;
     const starting=message===PLUGIN_STARTING_MESSAGE||message===lt(PLUGIN_STARTING_MESSAGE);
     if(!starting&&message!=='插件本机扩展未绑定'&&message!==lt('插件本机扩展未绑定'))throw error;
     if(Date.now()-started>=(starting?MANAGED_PLUGIN_STARTUP_MS+10000:consoleStartupWait))throw Error(lt('插件服务尚未启动，请在开发者诊断中查看状态后重试。'));
     await new Promise(resolve=>setTimeout(resolve,starting?1000:600));
     continue;
    }
    const value=result.embeddedConsole||result.embeddedPlugin,plugin=!!result.embeddedPlugin;
    if(!(plugin?validPluginConsole(value):validServiceConsole(value)))throw Error(lt('控制台地址无效'));
    if(epoch!==active.current){
     await bridge.robotsPanel({...selectedTarget,ticket:value.ticket,action:plugin?'close-plugin-console':'close-console'}).catch(()=>{});
     return;
    }
    setWebPanel({value,target:selectedTarget,plugin});
    return;
   }
  }catch(error){if(epoch===active.current)onError((error as Error).message)}
  finally{setOpeningConsole('');setBusy(false)}
 }
 async function review(read:()=>Promise<ImportFolder>){if(busy||reading.current)return;reading.current=true;setBusy(true);setPending(null);setImportStatus({phase:'checking'});try{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));const selected=await read(),{text,name,service}=selected;if(JSON.parse(text).format!=='tongpin-plugin-v2')throw Error(lt('请选择包含 manifest.json 的插件文件夹'));const inspection=await client().robotsInspect({package:text,service:service?.metadata});setPending({...selected,inspection});setImportStatus({phase:'ready',name})}catch(e){const message=(e as Error).message;setImportStatus({phase:'error',message});onError(message)}finally{reading.current=false;setBusy(false)}}
 async function folderPackage(files:{path:string,file:File}[],move=false){
  const pkg=await readRobotFolderFiles(files);
  const manifest=files.find(file=>file.path==='manifest.json')!;
  return {...pkg,proof:move?await nativeFolderProof(manifest.file):undefined};
 }
 async function chooseFolder(files:{path:string,file:File}[]){if(files.length)await review(()=>folderPackage(files))}
 async function drop(items:DataTransferItemList){
  dragDepth.current=0;setDragging(false);
  const count=items.length,entry=(items[0] as any)?.webkitGetAsEntry?.();
  await review(async()=>{
   if(count!==1||!entry?.isDirectory)throw Error(lt('请一次拖入一个完整插件文件夹'));
   const files:{path:string,file:File}[]=[];let visited=0;
   async function walk(item:any,prefix=''){
    if(files.length>66||++visited>128||prefix.split('/').length>8)throw Error(lt('插件文件或目录过多'));
    if(item.isFile){const file=await new Promise<File>((resolve,reject)=>item.file(resolve,reject));files.push({path:prefix+item.name,file});return}
    const reader=item.createReader();
    for(;;){const children:any[]=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));if(!children.length)break;for(const child of children)await walk(child,prefix+item.name+'/')}
   }
   const reader=entry.createReader();
   for(;;){const children:any[]=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));if(!children.length)break;for(const child of children)await walk(child)}
   return folderPackage(files,true);
  });
 }
 function download(content:BlobPart,name:string,type='text/plain;charset=utf-8'){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 async function exportPackage(id:string,channel=false,install=false){
  let value=await client().robotsExport({id,...(channel?target():{})});const p=JSON.parse(value.package);
  if(p.format!=='tongpin-plugin-v2')throw Error(lt('旧版机器人请向作者获取新版插件文件夹'));
  if(p.panel||p.privatePanel){
   if(channel){
    try{const local=await client().robotsExport({id});if(local.package===value.package)value=local;}catch{}
   }
   if(!value.service)throw Error(lt('请向发布者获取签名的完整插件'));
   if(install){setView('library');return}
  }
  if(install){setView('library');await review(async()=>({text:value.package,name:p.name}));return}
  const {files,...manifest}=p,folder:Record<string,Uint8Array>={};
  folder[id+'/manifest.json']=strToU8(JSON.stringify(manifest,null,2));
  for(const [name,value] of Object.entries(files)){
   const type=pluginWebType(p.panel?.webRoot,name);
   folder[id+'/'+name]=pluginWebBinary(type)?Uint8Array.from(atob(String(value)),c=>c.charCodeAt(0)):strToU8(String(value));
  }
  if(value.service){
   folder[id+'/'+serviceMetadata]=strToU8(JSON.stringify(value.service,null,2));
   if(value.service.bytes){
    const archive:Blob=await client().robotsServiceDownload(id);
    folder[id+'/'+serviceArchive]=new Uint8Array(await archive.arrayBuffer());
   }
  }
  download(new Uint8Array(zipSync(folder,{level:value.service?0:6})).buffer,id+'-插件文件夹.zip','application/zip');
 }
 if(webPanel)return <ServiceConsole value={webPanel.value} target={webPanel.target} plugin={webPanel.plugin} onBack={()=>setWebPanel(null)}/>;
 if(developer)return <RobotDeveloper target={developer} onBack={()=>setDeveloper(null)} onError={onError}/>;
 if(policy)return <RobotPermissions target={policy} onBack={()=>setPolicy(null)} onError={onError}/>;

 if(privatePlugin)return <RobotPrivateSettings target={privatePlugin} onBack={()=>setPrivatePlugin(null)} onError={onError}/>;
 if(guide!==null)return <><h2 id="modal-title"><BookOpen size={23}/>{lt("机器人文档教学")}</h2><button className="text-button" onClick={()=>setGuide(null)}>{lt("← 返回机器人库")}</button><button className="text-button" onClick={()=>download(guide,lt("声栖机器人-v2-开发规范.md"))}>{lt("下载参考文档")}</button><article className="robot-guide"><pre>{guide}</pre></article></>;
 const rooms=channels(data?.rooms||[]),library=(data?.library||[]).filter((r:any)=>(r.name+' '+r.description+' '+r.author).toLowerCase().includes(query.toLowerCase())),attached=data?.attached||[];
 const selectedRoom=rooms.find(r=>r.key===selected.channel);
 const inspect=(report:any)=><div className="plugin-inspection"><div className="plugin-check-title"><ShieldCheck size={18}/><strong>{lt("结构与权限检查通过")}</strong></div><p>{lt("检查清单、文件格式和权限范围，不代表已完成恶意代码鉴定。只导入你信任的来源。")}</p><div className="plugin-permission-tags">{[['chat','频道聊天'],['audio','播放音频'],['screen','发布屏幕共享画面'],['screenAudio','发布屏幕共享声音'],['camera','发布摄像头画面'],['storage','独立存储'],['settings','私密设置']].filter(([key])=>report?.permissions?.[key]).map(([key,label])=><span key={key}>{lt(label)}</span>)}<span>{lt(report?.sandbox==='restricted-worker'?'受限代码沙箱':'声明式规则')}</span></div>{report?.warnings?.length>0&&<ul>{report.warnings.map((warning:string)=><li key={warning}>{lt(warning)}</li>)}</ul>}<small>{lt("网络网站")}: {report?.domains?.length?report.domains.join(' · '):lt("未申请网络权限")}</small><code>SHA256 {report?.sha256}</code></div>;
 return <><div className="robot-hub-title"><span className="robot-hub-mark"><Bot size={26}/></span><div><h2 id="modal-title">{lt("机器人库")}</h2><p>{lt("让频道多一点可能。")}</p></div><span className="robot-safe-label"><ShieldCheck size={14}/>{lt("受限沙箱")}</span></div>
 <div className="robot-hub-layout"><nav className="robot-hub-nav" aria-label={lt("机器人分类")}><button className={view==='library'?'active':''} aria-pressed={view==='library'} onClick={()=>setView('library')}><Layers size={18}/>{lt("我的机器人")}<small>{data?.library?.length||0}</small></button><button className={view==='channel'?'active':''} aria-pressed={view==='channel'} onClick={()=>setView('channel')}><Bot size={18}/>{lt("频道机器人")}<small>{attached.length}</small></button><button onClick={()=>void run(async()=>setGuide((await client().robotsDocs()).text))}><BookOpen size={18}/>{lt("开发文档")}</button><div className="robot-nav-bottom"><button disabled={busy} onClick={()=>void run(async()=>{setFolderPath(data?.folder||'');const result=await client().robotsFolder();setFolderPath(result.path||data?.folder||'')})}><FolderOpen size={17}/>{lt("本机插件文件夹")}</button><small>{lt("插件保存在本机，添加到频道后才运行。")}</small>{folderPath&&<button title={folderPath} onClick={()=>void run(()=>navigator.clipboard.writeText(folderPath))}>{lt("复制插件目录路径")}</button>}</div></nav>
 <div className="robot-hub-content"><div className="robot-hub-toolbar"><div><h3>{lt(view==='library'?'我的机器人':'频道机器人')}</h3><p>{lt(view==='library'?'导入、检查和管理你的插件。':'为每个频道安排自己的机器人。')}</p></div>{view==='library'&&canUpdate?<button className="button small outline" disabled={busy||checkingUpdates} onClick={()=>void checkUpdates()}>{checkingUpdates?<LoadingRing size={15}/>:<RefreshCw size={15}/>}{lt('检查更新')}</button>:<button className="icon-btn" aria-label={lt("刷新机器人和频道列表")} disabled={busy} onClick={()=>void run(refresh)}><RefreshCw size={18}/></button>}</div>
 <div className="robot-targets">
  <label className="robot-target"><span>{lt('目标频道')}</span><select aria-label={lt('机器人目标频道')} disabled={busy} value={selected.channel} onChange={e=>choose({channel:e.target.value,group:''})}>
   <option value="">{lt('请选择自己的频道')}</option>{rooms.map(r=><option key={r.key} value={r.key}>{r.name}{r.remote?lt(' · 当前朋友的频道'):r.status==='paused'?lt(' · 已停止'):''}</option>)}
  </select><i className={selectedRoom?.status==='active'?'online':''} aria-hidden="true"/></label>
  {selectedRoom&&<label className="robot-target"><span>{lt('频道内房间')}</span><select aria-label={lt('机器人目标房间')} disabled={busy||!selectedRoom.groups?.length} value={selected.group} onChange={e=>choose({channel:selected.channel,group:e.target.value})}>
   <option value="">{selectedRoom.defaultName||lt('公共客厅')}{lt(' · 默认房间')}</option>{selectedRoom.groups?.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}
  </select></label>}
 </div>
 {data?.error&&<div className="info-note">{lt(data.error)}</div>}
 {view==='library'&&<><input ref={folderInput} type="file" {...({webkitdirectory:"",directory:""} as any)} multiple hidden aria-label={lt("选择机器人插件文件夹")} onChange={e=>{const files=Array.from(e.target.files||[]);void chooseFolder(files.map(file=>({file,path:(file.webkitRelativePath||file.name).split('/').slice(1).join('/')})));e.target.value=''}}/>
 <div className="robot-import-row"><button className={"robot-import-zone"+(dragging?" drag-active":"")+(importStatus?.phase==='checking'?" is-checking":"")} aria-busy={busy} disabled={busy} onClick={()=>folderInput.current?.click()} onDragEnter={e=>{e.preventDefault();dragDepth.current++;setDragging(true)}} onDragLeave={e=>{e.preventDefault();if(--dragDepth.current<=0){dragDepth.current=0;setDragging(false)}}} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'}} onDrop={e=>{e.preventDefault();void drop(e.dataTransfer.items)}}><span>{busy?<LoadingRing size={22}/>:dragging?<Download size={22}/>:<Plus size={22}/>}</span><div><strong>{lt(busy?"正在处理插件…":dragging?"松开鼠标，开始检查插件":"点击或拖入机器人")}</strong><small>{lt("仅支持包含 manifest.json 的插件文件夹")}</small></div><Upload size={18}/></button><button className="button outline" disabled={busy} onClick={()=>folderInput.current?.click()}><FolderOpen size={17}/>{lt("选择文件夹")}</button></div>
 {importStatus&&<div className={'robot-import-status '+importStatus.phase} role={importStatus.phase==='error'?'alert':'status'} aria-live="polite">{['checking','importing'].includes(importStatus.phase)?<LoadingRing size={18}/>:importStatus.phase==='error'?<AlertCircle size={18}/>:<Check size={18}/>}<div><strong>{lt(importStatus.phase==='checking'?'正在读取并检查插件…':importStatus.phase==='importing'?'正在保存机器人…':importStatus.phase==='ready'?'检查完成，请在下方确认权限':importStatus.phase==='success'?'机器人已导入，可以添加到频道':'插件未能导入')}</strong><small>{[importStatus.name,importStatus.message].filter(Boolean).join(' · ')||lt('检查文件结构、格式和所需权限')}</small></div>{['checking','importing'].includes(importStatus.phase)&&<i className="robot-import-progress"/>}</div>}
 {pending&&<section className="robot-import-review"><div className="robot-hub-toolbar"><strong>{lt("准备导入")}: {pending.name}</strong><button className="text-button" onClick={()=>{setPending(null);setImportStatus(null)}}>{lt("取消")}</button></div>{inspect(pending.inspection)}{!!pending.proof&&<p>{lt("确认后会将拖入的文件夹移到本机插件目录。")}</p>}<button className="button" disabled={busy} onClick={()=>void run(async()=>{setImportStatus({phase:'importing',name:pending.name});try{const service=pending.service,staged=service?.archive?await client().robotsStageService(service.archive,service.metadata):undefined;const result=await client().robotsInstall({package:pending.text,expectedSha:pending.inspection.sha256,folder:true,proof:pending.proof,serviceTicket:staged?.ticket,service:staged?undefined:service?.metadata});setImportStatus({phase:'success',name:pending.name,message:result.installation?.moved?lt('已移入本机插件文件夹'):lt('已保存到本机插件文件夹')});if(result.installation?.cleanupPending)onError(lt('插件已安装，但旧文件暂时无法清理'));setPending(null)}catch(e){setImportStatus({phase:'error',message:(e as Error).message});throw e}})}><Check size={16}/>{lt("确认权限并导入")}</button></section>}
 <label className="robot-search"><Search size={17}/><input aria-label={lt("搜索机器人")} placeholder={lt("搜索名称、作者或功能")} value={query} onChange={e=>setQuery(e.target.value)}/><small>{library.length}</small></label>
 {updateStatus&&<div className="robot-update-status" role="status">{updateStatus}</div>}
 <div className="robot-card-grid">{library.map((r:any)=>{
  const available=updates.find(item=>item.id===r.id);
  const running=attached.some((a:any)=>a.id===r.id),isMusic=r.permissions?.audio&&r.permissions?.services?.length>0;
  const progress=updateProgress?.id===r.id?updateProgress:null;
  const review=updateReview?.release.id===r.id?updateReview:null;
  return <article className="robot-card" key={r.id}>
   <header><span className={'robot-card-icon '+(isMusic?'music':'')}>{isMusic?<Music2 size={25}/>:<Bot size={25}/>}</span>
    <div><strong>{r.name}</strong><small>v{r.version} · {r.author||lt('未署名作者')}</small></div>
    <button className="icon-btn" aria-label={lt('插件详情 ')+r.name} aria-expanded={details===r.id} onClick={()=>setDetails(details===r.id?'':r.id)}><MoreHorizontal size={19}/></button>
   </header>
   <p>{r.description||lt('这个插件还没有简介。')}</p>
   <div className="robot-card-tags"><span><ShieldCheck size={12}/>{lt('已检查清单')}</span>{running&&<span className="running">{lt('已在频道运行')}</span>}</div>
   <footer>
    <div className="robot-card-primary">
     {progress?<PluginProgress value={progress}/>:<>
      <button className="button small" disabled={busy||!!review||!data.canManage||selectedRoom?.status!=='active'||running} onClick={()=>void run(()=>client().robotsAttach({...target(),id:r.id}))}>{running?<Check size={14}/>:<Plus size={14}/>} {lt(running?'已添加':'添加到频道')}</button>
      {available&&<button className="button small robot-update-button" disabled={busy||checkingUpdates||!!review} onClick={()=>void updateAction('prepare',available)}>
       <Download size={14}/>{lt('可更新')}<small>v{available.version}</small>
      </button>}
     </>}
    </div>
    <button className="icon-btn" aria-label={lt('导出机器人 ')+r.name} disabled={busy} onClick={()=>void run(()=>exportPackage(r.id))}><Download size={17}/></button>
    <button className="icon-btn" aria-label={lt('删除本机机器人 ')+r.name} disabled={busy} onClick={()=>setConfirm(r.id)}><Trash2 size={16}/></button>
   </footer>
   {review&&<section className="robot-import-review robot-inline-review">
    <strong>{lt('更新 {0} 到 v{1}',review.release.name,review.release.version)}</strong>
    {review.release.notes&&<p className="robot-update-notes">{review.release.notes}</p>}
    {review.requiresReview!==false&&inspect(review.inspection)}
    {review.running&&<p>{lt('更新会停止正在运行的此插件。更新后可以重新添加，插件设置和账号会保留。')}</p>}
    <div className="robot-review-actions">
     <button className="button small" disabled={busy} onClick={()=>void installUpdate(review)}><ShieldCheck size={15}/>{lt(review.running?'停止并更新':'确认权限并更新')}</button>
     <button className="text-button" disabled={busy} onClick={()=>setUpdateReview(null)}>{lt('取消')}</button>
    </div>
   </section>}
   {details===r.id&&<div className="robot-card-details">
    {available&&<button className="text-button" disabled={busy||checkingUpdates} onClick={()=>void updateAction('ignore',available)}>{lt('忽略此版本')}</button>}
    {selected&&data.canManage&&<button className="text-button" onClick={()=>setDeveloper({...target(),id:r.id})}>{lt('开发者诊断')}</button>}
    {inspect(r.inspection)}<small>{r.commands.join(' · ')}</small>
    {r.format==='tongpin-plugin-v2'&&!r.permissions?.services?.length&&<button className="text-button" disabled={busy} onClick={()=>void run(()=>client().robotsReload({id:r.id}))}>{lt('重新载入代码')}</button>}
   </div>}
   {confirm===r.id&&<div className="robot-confirm"><span>{lt('移出所有运行频道后，将删除代码、插件设置和配对资料。')}</span><button className="text-button danger" onClick={()=>void run(async()=>{await client().robotsRemove({id:r.id});setConfirm('')})}>{lt('确认删除')}</button><button className="text-button" onClick={()=>setConfirm('')}>{lt('保留')}</button></div>}
  </article>
 })}</div>{!library.length&&<div className="robot-empty"><Bot size={38}/><strong>{lt(query?'没有匹配的机器人':'你的下一个频道伙伴')}</strong><p>{lt("导入一个插件，或从开发文档开始制作。")}</p></div>}</>}
 {view==='channel'&&<div className="robot-channel-list">{attached.map((r:any)=><article className="robot-channel-card" key={r.id}><span className="robot-card-icon music"><Bot size={23}/></span><div className="robot-channel-copy"><strong>{r.name}<small> v{r.version}</small></strong><p>{r.playing||lt(r.status)}</p>{r.audio&&<small>{lt("队列 ")}{r.queueSize??0}{lt(" 首")}</small>}</div><div className="robot-channel-actions">{(data.canManage||r.canConfigure)&&<button className="button small outline" onClick={()=>setDeveloper({...target(),id:r.id})}>{lt("开发者诊断")}</button>}{(data.canManage||r.canConfigure)&&<button className="button small outline" onClick={()=>setPolicy({...target(),id:r.id})}>{lt("机器人设置")}</button>}{(data.canManage||r.canConsole)&&r.panel&&<button className="button small" disabled={busy} onClick={()=>void openConsole(r.id)}>{openingConsole===r.id?<span className="robot-console-wait" role="status"><LoadingRing size={15} aria-hidden="true"/>{lt("正在启动控制台…")}</span>:lt("打开私密控制台")}</button>}{data.canManage&&r.settings&&<button className="button small outline" onClick={()=>setPrivatePlugin({...target(),id:r.id})}>{lt("插件私密设置")}</button>}<button className="text-button" disabled={busy} onClick={()=>void exportPackage(r.id,true,true).catch(e=>onError(e.message))}>{lt("保存到我的机器人库")}</button><button className="icon-btn" aria-label={lt("下载频道机器人 ")+r.name} onClick={()=>void run(()=>exportPackage(r.id,true))}><Download size={17}/></button>{data.canManage&&<button className="text-button danger" disabled={busy} onClick={()=>void run(()=>client().robotsDetach({...target(),id:r.id}))}>{lt("移出频道")}</button>}</div></article>)}{!attached.length&&<div className="robot-empty"><Bot size={38}/><strong>{lt("这个频道还没有机器人。")}</strong><p>{lt("到我的机器人中，选择插件添加到这个频道。")}</p><button className="button outline" onClick={()=>setView('library')}>{lt("选择机器人")}</button></div>}</div>}
 </div></div></>
}
