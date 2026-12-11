import https from 'node:https';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createReadStream,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmdirSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {noLinks} from './storage-location.mjs';
import {archiveName,descriptorName,nativeExtension} from './extension-package.mjs';
import {robotPackage} from './robot-format.mjs';
import {inspectPlugin} from './plugin-inspection.mjs';
import {newer} from './updates.mjs';

const fail=(message,status=400)=>Object.assign(Error(message),{status});
const idPattern=/^[a-z][a-z0-9.-]{2,79}$/;
const shaPattern=/^[a-f0-9]{64}$/;
const hasPanel=p=>!!(p.panel||p.privatePanel);
const versionPattern=/^\d{1,8}\.\d{1,8}\.\d{1,8}$/;
const validRelease=r=>r&&typeof r.id==='string'&&idPattern.test(r.id)&&typeof r.version==='string'&&versionPattern.test(r.version)&&typeof r.sha256==='string'&&shaPattern.test(r.sha256)&&typeof r.notes==='string'&&r.notes.length<=1500;
const releasePath=(r,file)=>'/updates/plugins/'+encodeURIComponent(r.id)+'/'+r.sha256+'/'+file;
function json(res,status,value){
 res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(value));
}
function unlink(file){try{unlinkSync(file)}catch(error){if(error.code!=='ENOENT')throw error}}

export class PluginReleaseStore{
 constructor(service){
  this.packages=service.robots.musicCenter.managed.packages;
  this.dir=noLinks(service.dataDir,path.join(service.dataDir,'plugin-releases'));
  mkdirSync(this.dir,{recursive:true});
  this.releases=new Map();this.downloads=new Map();this.retired=new Set();
  const entries=readdirSync(this.dir,{withFileTypes:true});
  for(const entry of entries){
   if(!entry.isFile()||!entry.name.endsWith('.json'))continue;
   try{
    const id=entry.name.slice(0,-5),record=this.record(id);
    if(record.release.id===id)this.releases.set(id,record.release);
   }catch{}
  }
  for(const entry of entries){
   if(entry.isDirectory()&&!entry.isSymbolicLink()&&/^\.publish-[a-zA-Z0-9]{6}$/.test(entry.name)){
    try{
     const folder=this.file(entry.name);
     for(const name of [descriptorName,archiveName,'manifest.json'])unlink(noLinks(folder,path.join(folder,name)));
     rmdirSync(folder);
    }catch{}
    continue;
   }
   if(!entry.isFile()||!/^archive-[a-f0-9]{64}\.zip$/.test(entry.name)||[...this.releases.values()].some(r=>'archive-'+r.sha256+'.zip'===entry.name))continue;
   try{unlink(this.file(entry.name))}catch{}
  }
 }
 file(name){return noLinks(this.dir,path.join(this.dir,name))}
 record(id){
  if(typeof id!=='string'||!idPattern.test(id))throw fail('插件标识无效');
  const file=this.file(id+'.json');
  if(statSync(file).size>2300000)throw fail('插件发布记录过大');
  const record=JSON.parse(readFileSync(file,'utf8'));
  if(!validRelease(record.release))throw fail('插件发布记录无效');
  return record;
 }
 list(){return [...this.releases.values()].sort((a,b)=>b.published-a.published)}
 publish(owner,{package:raw,expectedSha,serviceTicket,service,notes}={}){
  const pkg=robotPackage(raw),p=pkg.value;
  if(p.format!=='tongpin-plugin-v2'||!versionPattern.test(p.version)||pkg.sha256!==expectedSha)throw fail('请选择已检查的机器人插件文件夹');
  const old=this.releases.get(p.id);
  if(old&&!newer(p.version,old.version))throw fail('请发布比当前插件更高的版本');
  if(!old&&this.releases.size>=100)throw fail('主服务器最多发布 100 个插件');
  const release={id:p.id,name:p.name,version:p.version,sha256:pkg.sha256,published:Date.now(),notes:String(notes||'').slice(0,1500)};
  let prepare,descriptor;
  if(serviceTicket)prepare=this.packages.use(owner,serviceTicket,pkg);
  else if(service)prepare=this.packages.usePanel(service,pkg);
  else if(hasPanel(p))throw fail('私密控制台需要可信发布者签名，请导入完整插件',403);
  const stage=mkdtempSync(path.join(this.dir,'.publish-')),metadata=path.join(stage,descriptorName),archive=path.join(stage,archiveName),manifest=path.join(stage,'manifest.json');
  const zip=this.file('archive-'+pkg.sha256+'.zip');
  let moved=false,committed=false;
  try{
   if(prepare){
    prepare(stage,false);
    descriptor=this.packages.check(JSON.parse(readFileSync(metadata,'utf8')),pkg);
   }
   const oldPublisher=old&&this.record(p.id).service?.publisher;
   if(oldPublisher&&oldPublisher!==descriptor?.publisher)throw fail('新版插件需要沿用原发布者的签名',403);
   const record={release,package:JSON.parse(pkg.text),service:descriptor};
   writeFileSync(manifest,JSON.stringify(record),{flag:'wx',mode:0o600});
   if(descriptor&&nativeExtension(descriptor)){renameSync(archive,zip);moved=true}
   renameSync(manifest,this.file(p.id+'.json'));
   committed=true;this.releases.set(p.id,release);
   if(old)this.retire(this.file('archive-'+old.sha256+'.zip'));
   return release;
  }finally{
   if(serviceTicket)this.packages.discard(serviceTicket);
   if(moved&&!committed)try{unlink(zip)}catch{}
   for(const name of [metadata,archive,manifest])try{unlink(name)}catch{}
   try{rmdirSync(stage)}catch{}
  }
 }
 retire(file){
  if(this.downloads.has(file)){this.retired.add(file);return}
  try{unlink(file);this.retired.delete(file)}catch{this.retired.add(file)}
 }
 async serve(req,res,pathname){
  if(req.method!=='GET')return json(res,405,{error:'仅可读取插件更新'});
  if(pathname==='/updates/plugins')return json(res,200,{releases:this.list()});
  const match=pathname.match(/^\/updates\/plugins\/([a-z][a-z0-9.-]{2,79})\/([a-f0-9]{64})\/(package|archive)$/);
  if(!match||this.releases.get(match[1])?.sha256!==match[2])return json(res,404,{error:'插件更新已变化，请重新检查'});
  const record=this.record(match[1]);
  if(match[3]==='package')return json(res,200,record);
  if(!nativeExtension(record.service))return json(res,404,{error:'此插件没有本机服务文件'});
  const file=this.file('archive-'+match[2]+'.zip');
  if(!existsSync(file)||statSync(file).size!==record.service.bytes)return json(res,404,{error:'本机服务文件缺失或不完整'});
  this.downloads.set(file,(this.downloads.get(file)||0)+1);
  try{
   res.writeHead(200,{'Content-Type':'application/zip','Content-Length':record.service.bytes,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   await pipeline(createReadStream(file),res,{signal:AbortSignal.timeout(125000)});
  }finally{
   const n=this.downloads.get(file)-1;
   if(n)this.downloads.set(file,n);
   else{this.downloads.delete(file);if(this.retired.has(file))this.retire(file)}
  }
 }
}

export class PluginUpdater{
 constructor(service,agent){this.s=service;this.agent=agent;this.reviews=new Map();this.active=new Map()}
 async remote(target,pathname){
  const agent=this.agent(target.fp,target);
  try{
   const result=await this.s.remoteRequest({...target,agent},pathname);
   if(result.status!==200)throw fail(result.status===404?'主服务器未发布此插件版本，请重新检查':'插件更新服务暂不可用',result.status);
   return JSON.parse(result.body);
  }finally{agent.destroy()}
 }
 async download(target,release,descriptor,owner,progress){
  const agent=this.agent(target.fp,target);
  try{
   const result=await new Promise((resolve,reject)=>{
    const request=https.get({hostname:target.address,port:target.port,path:releasePath(release,'archive'),agent,timeout:18000},response=>{
     if(response.statusCode!==200){response.resume();reject(fail('插件服务包暂不可用，请重新检查'));return}
     const header=Buffer.from(JSON.stringify(descriptor)).toString('base64url');
     this.s.robots.musicCenter.managed.packages.stage(owner,header,response,progress).then(resolve,reject);
    });
    request.on('timeout',()=>request.destroy(fail('下载插件超时，请重试',408)));
    request.on('error',reject);
   });
   return result.ticket;
  }finally{agent.destroy()}
 }
 async action({action='check',id,sha256,ticket,automatic=false,stopRunning=false}={}){
  if(this.s.dedicated)throw fail('请在客户端机器人库检查更新',403);
  const owner=(await this.s.robots.user()).id,target=this.s.updater.source;
  if(action==='progress'){
   const job=this.active.get(owner);
   return {progress:job&&job.ticket===ticket?{phase:job.phase,received:job.received,bytes:job.bytes}:null};
  }
  if(action==='check'&&automatic&&!target)return {releases:[]};
  if(!target)throw fail('请先配置主服务器连接，再检查机器人更新');
  const packages=this.s.robots.musicCenter.managed.packages,db=this.s.db;
  if(action==='check'){
   const list=await this.remote(target,'/updates/plugins');
   if(target!==this.s.updater.source)throw fail('更新来源已更改，请重新检查');
   if(!Array.isArray(list.releases)||list.releases.length>100)throw fail('插件更新列表无效');
   const ignored=db.prepare('SELECT plugin,sha256 FROM plugin_update_ignores WHERE owner=? AND source=?').all(owner,target.fp);
   const installed=new Map(db.prepare("SELECT id,json_extract(package,'$.version') AS version FROM robot_library WHERE owner=?").all(owner).map(row=>[row.id,row.version]));
   return {releases:list.releases.filter(r=>validRelease(r)&&installed.has(r.id)&&newer(r.version,installed.get(r.id))&&!ignored.some(i=>i.plugin===r.id&&i.sha256===r.sha256))};
  }
  if(action==='apply'){
   const review=this.reviews.get(ticket);
   if(!review||review.owner!==owner||review.target!==target||Date.now()>review.expires)throw fail('插件检查已过期，请重新检查更新');
   if(this.active.has(owner))throw fail('已有插件正在更新，请稍候',409);
   if(this.running(owner,review.release.id).length&&!stopRunning)throw fail('请先停止正在运行的机器人，再安装新版',409);
   const job={ticket,phase:'downloading',received:0,bytes:nativeExtension(review.service)?review.service.bytes:0};
   this.active.set(owner,job);
   let serviceTicket;
   try{
    this.ready(owner,review);
    if(job.bytes)serviceTicket=await this.download(target,review.release,review.service,owner,received=>{job.received=received});
    job.phase='installing';
    this.ready(owner,review);
    const account=await this.s.robots.user();
    if(account.id!==owner||this.s.updater.source!==target)throw fail('账号或更新入口已更改，请重新检查');
    const running=this.running(owner,review.release.id);
    if(running.length&&!stopRunning)throw fail('请先停止正在运行的机器人，再安装新版',409);
    if(running.length){
     for(const live of running)await this.s.robots.stop(live);
     if((await this.s.robots.user()).id!==owner)throw fail('账号或更新入口已更改，请重新检查');
    }
    this.ready(owner,review);
    await this.s.robots.install({package:review.pkg.text,expectedSha:review.pkg.sha256,folder:true,serviceTicket,service:serviceTicket?undefined:review.service},{user:account,installedSha:review.installedSha});
    this.reviews.delete(ticket);
    return {version:review.release.version};
   }finally{this.active.delete(owner);if(serviceTicket)packages.discard(serviceTicket)}
  }
  if(!idPattern.test(id)||!shaPattern.test(sha256))throw fail('插件更新标识无效');
  const installed=db.prepare('SELECT package,sha256 FROM robot_library WHERE owner=? AND id=?').get(owner,id);
  if(!installed)throw fail('请先安装这个机器人');
  if(action==='ignore'){
   db.prepare('INSERT INTO plugin_update_ignores(owner,source,plugin,sha256) VALUES(?,?,?,?) ON CONFLICT(owner,source,plugin) DO UPDATE SET sha256=excluded.sha256').run(owner,target.fp,id,sha256);
   return {ok:true};
  }
  if(action!=='prepare')throw fail('插件更新操作无效');
  if(this.active.has(owner))throw fail('已有插件正在更新，请稍候',409);
  const {release,package:raw,service}=await this.remote(target,releasePath({id,sha256},'package'));
  if(target!==this.s.updater.source)throw fail('更新来源已更改，请重新检查');
  const pkg=robotPackage(raw),old=robotPackage(installed.package);
  if(!validRelease(release)||release.id!==id||release.sha256!==sha256||pkg.sha256!==sha256||pkg.value.id!==id||pkg.value.version!==release.version||
    pkg.value.format!=='tongpin-plugin-v2'||!newer(release.version,old.value.version))throw fail('插件版本或文件校验失败',403);
  if(service)packages.check(service,pkg);
  if(hasPanel(pkg.value)&&!service)throw fail('私密控制台需要可信发布者签名，请导入完整插件',403);
  const current=hasPanel(old.value)?this.s.robots.musicCenter.managed.installed(owner,id,old.sha256):null;
  if(hasPanel(old.value)&&(!current||current.descriptor.publisher!==service?.publisher))throw fail('新版插件需要沿用原发布者的签名',403);
  const requiresReview=!current||JSON.stringify(old.value.permissions)!==JSON.stringify(pkg.value.permissions)||
   old.value.messageMode==='commands'&&pkg.value.messageMode!=='commands'||
   JSON.stringify(old.value.commandAccess)!==JSON.stringify(pkg.value.commandAccess)||
   JSON.stringify(old.value.panel?.actions)!==JSON.stringify(pkg.value.panel?.actions)||
   JSON.stringify(old.value.privatePanel?.actions)!==JSON.stringify(pkg.value.privatePanel?.actions);
  for(const [key,review] of this.reviews)if(review.owner===owner||review.expires<Date.now())this.reviews.delete(key);
  const key=randomUUID();
  this.reviews.set(key,{owner,target,release,pkg,service,installedSha:installed.sha256,expires:Date.now()+300000});
  return {ticket:key,release,inspection:inspectPlugin(pkg.text),bytes:nativeExtension(service)?service.bytes:0,
   requiresReview,running:this.running(owner,id).length>0};
 }
 running(owner,id){return [...this.s.robots.live.values()].filter(live=>live.owner===owner&&live.id===id)}
 ready(owner,review){
  if(this.s.closed||this.s.updater.source!==review.target)throw fail('更新来源已更改，请重新检查');
  if(this.s.db.prepare('SELECT sha256 FROM robot_library WHERE owner=? AND id=?').get(owner,review.release.id)?.sha256!==review.installedSha)
   throw fail('本机插件已更改，请重新检查更新',409);
 }
}
