
import {MANAGED_PLUGIN_STARTUP_MS} from '../lib/plugin-startup.mjs';
import {maxPluginWebAsset,pluginWebType,pluginWebBinary} from '../lib/robot-web-files.mjs';
import {readPluginResponse} from './robot-plugin-response.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync,readdirSync,statSync} from 'node:fs';import path from 'node:path';import {randomBytes} from 'node:crypto';import {noLinks,atomicJSON} from './storage-location.mjs';import {pluginAcceptsMessage,pluginManifest,pluginHostAllowed} from './robot-plugin-format.mjs';import {robotPackage} from './robot-format.mjs';import {robotFetch,verifyAudio} from './robot-net.mjs';
export function writePluginFolder(root,p,folder=p.id){const dir=noLinks(root,path.join(root,folder));mkdirSync(dir,{recursive:true});for(const[name,text]of Object.entries(p.files)){const f=noLinks(dir,path.join(dir,name));mkdirSync(path.dirname(f),{recursive:true});writeFileSync(f,text,pluginWebBinary(pluginWebType(p.panel?.webRoot,name))?'base64':'utf8')}atomicJSON(noLinks(dir,path.join(dir,'manifest.json')),pluginManifest(p));return dir}
export function readPluginFolder(root,id){
 const dir=noLinks(root,path.join(root,id)),index=noLinks(dir,path.join(dir,'manifest.json'));
 if(!lstatSync(index).isFile())throw Error('插件缺少 manifest.json');
 const manifest=JSON.parse(readLimited(index).replace(/^\uFEFF/,''));
 if(manifest.format!=='tongpin-plugin-v2')throw Error('请选择含有有效 manifest.json 的机器人插件文件夹');
 const files=Object.create(null);let visited=0,size=0;
 function walk(folder,prefix='',depth=0){
  for(const item of readdirSync(folder,{withFileTypes:true})){
   if(++visited>128||depth>7)throw Error('插件文件或目录过多');
   const relative=prefix+item.name,absolute=noLinks(dir,path.join(folder,item.name));
   if(['manifest.json','service-package.json','service-runtime.zip'].includes(relative)){if(!item.isFile())throw Error('插件包含无效文件');continue;}
   if(item.isDirectory()){walk(absolute,relative+'/',depth+1);continue}
   if(!item.isFile())throw Error('插件文件夹中不能使用链接或特殊文件');
   const type=pluginWebType(manifest.panel?.webRoot,relative),length=lstatSync(absolute).size;
   size+=pluginWebBinary(type)?Math.ceil(length/3)*4:length;
   if(size>(manifest.panel?.webRoot?1572864:1048576))throw Error('插件文件超过大小限制');
   files[relative]=readLimited(absolute,type).replace(/^\uFEFF/,'');
  }
 }
 walk(dir);return robotPackage({...manifest,files});
}
export class PluginHost{
 constructor(robots,live){this.robots=robots;this.live=live;this.events=[];this.messageContexts=new Map();this.pending=new Map();this.seq=0;this.acks=0;this.closed=false;this.lastSeen=Date.now();this.lastWorkerBeat=0;this.polled=false;this.rpcTimes=[];this.active=0;this.netActive=0;this.generation=0;this.dataFile=noLinks(robots.root,path.join(robots.root,'data',live.owner,live.id,(live.wireRoom||live.room)+'.json'));this.data={};if(existsSync(this.dataFile))try{this.data=JSON.parse(readFileSync(this.dataFile,'utf8'))}catch{} }
 event(type,data){if(type==='message'){try{const command=this.live.p.commands.find(c=>pluginAcceptsMessage({...this.live.p,messageMode:'commands',commands:[c]},data.text)),access=command?(this.live.p.commandAccess?.[command]||'request'):'view';const row=this.robots.access({id:data.user.id},this.live.room);if(!row||this.robots.s.isBanned?.(data.user.id,this.live.channel))throw Error('成员已离开频道或被禁止访问');if(this.robots.s.permissionPolicy&&access!=='view')this.robots.s.permissionPolicy.require(data.user.id,this.live.channel,({request:'musicRequest',control:'musicControl',configure:'musicLogin'})[access]);else if(!this.robots.s.permissionPolicy&&access==='control'&&!['owner','admin'].includes(row.role)||!this.robots.s.permissionPolicy&&access==='configure'&&data.user.id!==this.live.owner)throw Error('没有此插件指令权限')}catch(e){return Promise.reject(e)}}for(const[k,v]of this.messageContexts)if(Date.now()-v.at>60000)this.messageContexts.delete(k);while(this.messageContexts.size>=128)this.messageContexts.delete(this.messageContexts.keys().next().value);if(type==='panelAction'&&data?.contextId)this.messageContexts.set(data.contextId,{data,at:Date.now(),panel:true});if(type==='message'&&data?.id){this.messageContexts.set(data.id,{data,at:Date.now()});for(const[id,value]of this.messageContexts)if(Date.now()-value.at>60000)this.messageContexts.delete(id);while(this.messageContexts.size>64)this.messageContexts.delete(this.messageContexts.keys().next().value)}if(this.closed||this.pending.size>=32)return Promise.reject(Error('插件事件队列已满或已停止'));const id=randomBytes(16).toString('hex'),contextId=type==='panelAction'?data.contextId:type==='message'?data.id:null;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>this.expire(id,type),type==='start'&&this.live.managedStartup?MANAGED_PLUGIN_STARTUP_MS+5000:25000);
   timer.unref();
   this.pending.set(id,{resolve,reject,timer,contextId,context:this.messageContexts.get(contextId)});
   this.events.push({id,seq:++this.seq,type,data});this.events=this.events.slice(-32);
  });
 }
 expire(id,type){
  const item=this.pending.get(id);if(!item)return;
  this.pending.delete(id);clearTimeout(item.timer);
  if(item.contextId)this.messageContexts.delete(item.contextId);
  if(item.context)item.context.expired=true;
  this.events=this.events.filter(event=>event.id!==id);
  if(type!=='start'&&this.live.managedStartup&&this.live.external&&Date.now()-this.lastWorkerBeat<9000){
   item.reject(Object.assign(Error('插件请求超时，请稍后重试'),{code:'PLUGIN_REQUEST_TIMEOUT'}));return;
  }
  item.reject(Error('插件处理超时，已停止该实例'));
  this.robots.say(this.live,'插件处理超时，已停止，请检查代码后重新添加');
  this.robots.stop(this.live);
 }
 state(after=0){this.polled=true;this.lastSeen=Date.now();this.acks=Math.max(this.acks,Math.min(this.seq,Number(after)||0));this.events=this.events.filter(e=>e.seq>this.acks);return{events:this.events,seq:this.seq,developer:!!this.robots.policy.options(this.live.room,this.live.id).developer}}
 invalidatePolicy(){this.generation++}
 close(){this.closed=true;this.generation++;for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(Error('插件已停止'))}this.pending.clear();this.events=[]}
 async rpc({method,args=[]}={}){
  if(this.closed)throw Error('插件已停止');if(!Array.isArray(args))throw Error('插件调用参数无效');
  if(method==='video.publish')return this.robots.video.publish(this.live,args[0]);
  if(method==='video.stop')return this.robots.video.stop(this.live,args[0]);
  if(method==='complete'){const[id,value,error]=args,item=this.pending.get(id);if(item){this.pending.delete(id);if(item.contextId)this.messageContexts.delete(item.contextId);clearTimeout(item.timer);error?(this.robots.diagnostics.record(this.live,'event',String(error)),item.reject(Error(String(error).slice(0,500)))):item.resolve(value)}return{ok:true}}
  if(method==='crash'){this.robots.diagnostics.record(this.live,'crash',String(args[0]));this.robots.say(this.live,'插件已停止，请在开发者模式查看诊断');this.robots.stop(this.live);return{ok:true}}
  if(method==='heartbeat'){this.lastSeen=this.lastWorkerBeat=Date.now();return{ok:true}}
  this.rpcTimes=this.rpcTimes.filter(t=>Date.now()-t<60000);if(this.rpcTimes.length>=240||this.active>=8)throw Error('插件调用过于频繁');this.rpcTimes.push(Date.now());this.active++;const generation=this.generation,p=this.live.p;const permitted=key=>{if(!this.robots.policy.allow(this.live,key))throw Error('此机器人的 '+key+' 权限已关闭');if(!p.permissions[key])throw Error('插件未声明 '+key+' 权限')};const alive=()=>{if(this.closed||generation!==this.generation)throw Error('插件已停止或播放请求已取消')};
  try{
   if(method==='debug.log'){this.robots.diagnostics.record(this.live,'log',String(args[0]||'').slice(0,1000));return{enabled:!!this.robots.policy.options(this.live.room,this.live.id).developer}}
   if(method==='files.send'||method==='files.sendImage'){permitted('files');return await this.robots.attachments.send(this.live,args[0],method==='files.sendImage')}
   if(method==='settings.save'){permitted('settings');const context=this.messageContexts.get(args[1]);if(!context?.panel||context.data.actor.access!=='configure'||Date.now()-context.at>25000)throw Error('配置身份无效');const user=this.robots.s.db.prepare('SELECT id,name FROM users WHERE id=?').get(context.data.actor.id);this.robots.panels.authorize(user,this.live,'configure');this.robots.privateSettings.save(this.live,args[0]);this.live.secretValues={...args[0]};return{ok:true}}
   if(method==='settings.get'){permitted('settings');this.live.secretValues=this.robots.privateSettings.load(this.live);return this.live.secretValues}
   if(method==='settings.publish'){permitted('settings');const value=args[0];if(!value||typeof value!=='object'||typeof(value.status??'')!=='string'||String(value.status||'').length>500||typeof(value.qrText??'')!=='string'||Buffer.byteLength(String(value.qrText||''),'utf8')>1024)throw Error('私密页面内容无效');this.privateView={status:String(value.status||''),qrText:String(value.qrText||'')};return{ok:true}}
   if(method==='services.bind'||method==='services.command'||method==='services.status'){
    if(!p.permissions.services?.includes(args[0]))throw Error('插件未获准使用此本机服务');
    if(method==='services.bind')return this.robots.musicCenter.bind(this.live);
    if(method==='services.status')return this.live.centerState||{playing:false};
    const context=this.messageContexts.get(args[1]);if(!context||Date.now()-context.at>60000)throw Error('指令身份已过期');this.messageContexts.delete(args[1]);
    const {data}=context;if(context.panel)throw Error('不能把页面身份用于聊天指令');
    const authorize=()=>{
     alive();if(context.expired||Date.now()-context.at>60000)throw Error('指令身份已过期');
     this.robots.access({id:data.user.id},this.live.room);
     const member=this.robots.s.db.prepare("SELECT CASE WHEN r.owner=m.user_id THEN 'owner' ELSE m.role END role FROM members m JOIN rooms r ON r.id=m.room_id WHERE m.room_id=? AND m.user_id=?").get(this.live.channel,data.user.id);
     if(!member||this.robots.s.isBanned?.(data.user.id,this.live.channel))throw Error('成员已离开频道或被禁止访问');
     const access=p.commandAccess?.[String(data.text).trim().replace(/^！/,'!').match(/^![a-z][a-z0-9_-]*/i)?.[0]?.toLowerCase()]||'request';
     const policy=this.robots.s.permissionPolicy,caps=policy?.effective(data.user.id,this.live.channel);
     if(policy&&access!=='view')policy.require(data.user.id,this.live.channel,({request:'musicRequest',control:'musicControl',configure:'musicLogin'})[access]);
     if(!policy&&access==='control'&&!['owner','admin'].includes(member.role)||!policy&&access==='configure'&&member.role!=='owner')throw Error('没有此插件指令权限');
     return {...data,user:{...data.user,role:member.role,...(caps?{permissions:caps}:{})}};
    };
    await this.robots.musicCenter.command(this.live,authorize(),authorize);return{ok:true};
   }
   if(method==='connector.request'){permitted('connector');const[operation,payload,contextId]=args,context=this.messageContexts.get(contextId);if(!context?.panel||Date.now()-context.at>25000)throw Error('插件页面身份已过期');if(typeof operation!=='string'||!/^[a-z][a-zA-Z0-9_]{0,47}$/.test(operation)||JSON.stringify(payload??null).length>16384)throw Error('扩展调用参数无效');const actor=context.data.actor,user=this.robots.s.db.prepare('SELECT id,name FROM users WHERE id=?').get(actor.id);this.robots.panels.authorize(user,this.live,actor.access);const value=await this.robots.musicCenter.request('plugin',{room:this.live.room,operation,payload,actor:{id:actor.id,name:user.name,access:actor.access},plugin:p.id},this.live,value=>{alive();if(context.expired||Date.now()-context.at>25000)throw Error('插件页面身份已过期');this.robots.panels.authorize(user,this.live,actor.access);return value});alive();this.robots.panels.authorize(user,this.live,actor.access);return value}
   if(method==='chat.send'){if(!this.robots.policy.allow(this.live,'chat'))return{ok:true,muted:true};permitted('chat');if(typeof args[0]!=='string'||args[0].length>2000)throw Error('聊天消息最多2000字');this.robots.say(this.live,args[0]);return{ok:true}}
   if(method==='context'){const row=this.robots.s.db.prepare('SELECT name FROM rooms WHERE id=?').get(this.live.channel);return{api:'tongpin-plugin-api-v1',room:{id:this.live.room,name:row?.name},plugin:pluginManifest(p)}}
   if(method==='assets.read'){if(!Object.hasOwn(p.files,args[0]))throw Error('资源不在插件包内');return p.files[args[0]]}
   if(method==='storage.get'){permitted('storage');return Object.hasOwn(this.data,String(args[0]))?this.data[String(args[0])]:null}
   if(method==='storage.set'){permitted('storage');if(typeof args[0]!=='string'||!/^[-a-zA-Z0-9_.]{1,80}$/.test(args[0]))throw Error('存储键无效');const next={...this.data,[args[0]]:args[1]};if(Buffer.byteLength(JSON.stringify(next))>131072)throw Error('每个插件每频道存储最多128KB');mkdirSync(path.dirname(this.dataFile),{recursive:true});atomicJSON(this.dataFile,next);this.data=next;return{ok:true}}
   if(method==='net.request'){if(!this.robots.policy.allow(this.live,'network'))throw Error('此机器人的网络权限已关闭');if(this.netActive>=3)throw Error('同时最多3个网络请求');this.netActive++;try{const options=args[0]||{};if(!['GET','POST'].includes(options.method||'GET')||options.body&&Buffer.byteLength(String(options.body))>16384)throw Error('网络请求方法或大小无效');const headers=safeHeaders(options.headers);const r=await robotFetch(options.url,{headers,method:options.method||'GET',body:options.body,allowHost:h=>pluginHostAllowed(p,h)});const text=await readPluginResponse(r);alive();return{status:r.statusCode,url:r.robotURL,headers:{'content-type':r.headers['content-type']||'','set-cookie':r.robotSetCookies||[]},text}}finally{this.netActive--}}
   if(method.startsWith('audio.')){permitted('audio');const live=this.live;
    if(method==='audio.stop'){this.generation++;live.queue=[];this.robots.select(live,null);return{ok:true}}
    if(method==='audio.skip'){this.generation++;this.robots.next(live);return{ok:true}}
    if(method==='audio.queue')return{current:publicTrack(live.current),queue:live.queue.map(publicTrack),playing:!!live.playing};
    if(method==='audio.enqueue'){if(live.queue.length>=50)throw Error('队列已满');const track=await this.track(args[0]);alive();if(live.current)live.queue.push(track);else this.robots.select(live,track);return{queued:live.queue.length,title:track.title}}
   }
   throw Error('未知插件API：'+String(method).slice(0,60));
  }catch(error){this.robots.diagnostics.record(this.live,method,error.message);throw error}finally{this.active--}
 }
 async track(raw){if(!raw||typeof raw.url!=='string'||typeof raw.title!=='string')throw Error('音轨需要 title 和 url');const p=this.live.p,track={title:raw.title.slice(0,160),url:raw.url,platform:'plugin',source:String(raw.source||p.name).slice(0,80),headers:safeHeaders(raw.headers),data:JSON.parse(JSON.stringify(raw.data??null))};if(JSON.stringify(track).length>16384)throw Error('音轨描述过大');const result=await verifyAudio(track,{allowHost:h=>pluginHostAllowed(p,h),headers:track.headers});if(this.closed)throw Error('插件已停止');return result}
 async refresh(track){const raw=await this.event('resolveAudio',{track:publicTrack(track)});return this.track({...raw,title:raw?.title||track.title,data:raw?.data??track.data})}
}
function publicTrack(t){if(!t)return null;return{title:t.title,url:t.url,source:t.source,data:t.data??null}}
function safeHeaders(raw={}){if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('请求头无效');const result={};for(const[k,v]of Object.entries(raw)){if(!['accept','content-type','referer','cookie','authorization'].includes(k.toLowerCase())||typeof v!=='string'||v.length>8192||/[\r\n]/.test(v))throw Error('请求头不受支持');result[k]=v}return result}

function readLimited(file,type=''){if(statSync(file).size>(type?maxPluginWebAsset:262144))throw Error('插件单个文件超过大小限制');return readFileSync(file,pluginWebBinary(type)?'base64':'utf8')}
