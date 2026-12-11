import {fork} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {unzipSync} from 'fflate';
import {noLinks} from './storage-location.mjs';
import {ExtensionPackages,verifiedArchive,extensionTemp,pruneExtensionTemp} from './extension-package.mjs';
import {MediaTools} from './media-tools.mjs';

export class ManagedServices{
 constructor(host){
  this.h=host;this.s=host.s;this.jobs=new Map();this.packages=new ExtensionPackages(this.s);
  this.s.mediaTools??=new MediaTools(this.s);
  void pruneExtensionTemp(this.s.dataDir,'extension-runtime').catch(()=>{});
  this.closed=false;
 }
 folder(owner,id){const base=this.h.robots.folder(owner);return noLinks(base,path.join(base,id))}
 installed(owner,id,sha256){const item=this.packages.installed(this.folder(owner,id));return item&&item.descriptor.plugin===id&&item.descriptor.pluginSha===sha256?item:null}
 supports(live){return !!this.installed(live.owner,live.id,live.packageHash)?.archive}
 async unpack(item,folder){
  const source=verifiedArchive(item);
  const seen=new Set();let bytes=0;
  const entries=unzipSync(source,{filter:file=>{
   const name=file.name,parts=name.replace(/\/$/,'').split('/');
   if(name.length>250||parts.length>22||parts.some(p=>!p||p==='.'||p==='..'||/[\\:\x00-\x1f<>"|?*]/.test(p)||/[ .]$/.test(p)||/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p)))throw Error('插件服务包含无效路径');
   const key=name.toLowerCase();if(seen.has(key))throw Error('插件服务包含重复路径');
   seen.add(key);bytes+=file.originalSize;
   if(seen.size>12000||bytes>180*1024*1024)throw Error('插件服务解压超限');
   return !name.endsWith('/');
  }});
  if(!Object.hasOwn(entries,'service.cjs'))throw Error('插件服务缺少入口');
  for(const [name,content] of Object.entries(entries)){
   const target=noLinks(folder,path.join(folder,name));
   await fs.mkdir(path.dirname(target),{recursive:true});
   await fs.writeFile(target,content,{flag:'wx'});
  }
 }
 async start(live,progress=()=>{}){
  const {owner,id,packageHash}=live,key=owner+':'+id;
  if(this.closed)throw Error('服务正在关闭');
  const existing=this.jobs.get(key);
  if(existing){
   if(existing.hash!==packageHash)throw Error('请先移出正在运行的旧版插件');
   return existing.ready;
  }
  const item=this.installed(owner,id,packageHash);
  if(!item?.archive)return null;
  const job={key,hash:packageHash};this.jobs.set(key,job);
  job.ready=this.launch(job,owner,id,item,progress);
  try{return await job.ready}catch(e){if(this.jobs.get(key)===job)await this.stop(owner,id);else await this.clean(job);throw e}
 }
 async launch(job,owner,id,item,progress){
  const root=extensionTemp(this.s.dataDir,'extension-runtime');
  const home=noLinks(this.s.dataDir,path.join(this.s.dataDir,'extension-data',owner,id));
  const binary=item.descriptor.media?await this.s.mediaTools.get(progress):null;
  if(this.closed||job.cancelled)throw Error('插件服务启动已取消');
  progress('正在启动插件服务…');
  await fs.mkdir(root,{recursive:true});
  const folder=job.folder=await fs.mkdtemp(path.join(root,'service-'));
  await this.unpack(item,folder);
  await fs.mkdir(home,{recursive:true});
  if(this.closed||job.cancelled)throw Error('插件服务启动已取消');
  const platform=this.s.platformRuntime?.remotePanels?'linux':process.platform;
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(?:path|systemroot|windir|temp|tmp|appdata|localappdata|userprofile|home|lang|lc_.+|https?_proxy|no_proxy|ssl_cert_(?:file|dir))$/i.test(key)));
  Object.assign(env,{TONGPIN_EXTENSION_HOME:home,TONGPIN_HOST_DATA:this.s.dataDir,TONGPIN_HOST_OWNER:owner,TONGPIN_PARENT_PID:String(process.pid),TONGPIN_COMPONENT_PLATFORM:platform,TONGPIN_VAULT_HELPER:path.join(this.s.root,'AccountVault.exe'),...(binary?{FFMPEG_BIN:binary}:{})});
  const child=job.child=fork(path.join(folder,'service.cjs'),[],{cwd:folder,execArgv:[],windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],env});
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{child.kill();reject(Error('插件服务启动超时'))},65000);
   child.once('message',m=>{
    clearTimeout(timer);
    try{
     if(!m?.ready||!/^TPX1-[A-Za-z0-9_-]{40,800}$/.test(m.code||''))throw Error(String(m?.error||'插件服务未就绪').slice(0,400));
     const config=JSON.parse(Buffer.from(m.code.slice(5),'base64url'));
     if(!Number.isInteger(config.port)||config.port<1||config.port>65535||!/^[a-f0-9]{64}$/.test(config.token||''))throw Error('插件服务返回的连接信息无效');
     resolve(config);
    }catch(e){reject(e)}
   });
   child.once('error',e=>{clearTimeout(timer);reject(e)});
   child.once('exit',()=>{
    clearTimeout(timer);reject(Error('插件服务已退出'));
    if(this.jobs.get(job.key)===job)this.jobs.delete(job.key);
    void this.clean(job);
   });
  });
 }
 async clean(job){
  const folder=job.folder;
  if(folder&&path.dirname(folder)===extensionTemp(this.s.dataDir,'extension-runtime')&&path.basename(folder).startsWith('service-')){
   await fs.rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
  }
 }
 async stop(owner,id){
  const key=owner+':'+id,job=this.jobs.get(key);
  if(!job)return;
  job.cancelled=true;
  this.jobs.delete(key);
  const child=job.child;
  if(child){
   if(child.connected)child.send({close:true},()=>{});
   await new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null)return r();const timer=setTimeout(()=>{child.kill();r()},3500);child.once('exit',()=>{clearTimeout(timer);r()})});
  }
  await job.ready.catch(()=>{});
  await this.clean(job);
 }
 async close(){
  this.closed=true;this.packages.close();
  await Promise.allSettled([...this.jobs.keys()].map(key=>this.stop(...key.split(':'))));
 }
}
