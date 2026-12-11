import {createHash,createPublicKey,randomUUID,verify} from 'node:crypto';
import {createReadStream,createWriteStream,readFileSync,lstatSync,copyFileSync,writeFileSync,mkdirSync,openSync,fstatSync,readSync,closeSync,existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {noLinks} from './storage-location.mjs';

export const descriptorName='service-package.json',archiveName='service-runtime.zip',maxServiceArchive=64*1024*1024;
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const sha=/^[a-f0-9]{64}$/,id=/^[a-z][a-z0-9.-]{2,79}$/;
export const extensionPayload=d=>JSON.stringify([d.format,d.publisher,d.plugin,d.service,d.pluginSha,d.archiveSha,d.bytes,d.media===true]);
export const nativeExtension=d=>d?.format==='tongpin-service-package-v1';
export const publisherId=key=>createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex');
export function verifiedArchive(item){
 const {bytes,archiveSha}=item.descriptor,fd=openSync(item.archive,'r');
 try{
  const stat=fstatSync(fd);
  if(!stat.isFile()||stat.size!==bytes)throw fail('插件服务文件已变化，请重新导入',403);
  const content=Buffer.alloc(bytes);let offset=0;
  while(offset<bytes){const n=readSync(fd,content,offset,bytes-offset,null);if(!n)break;offset+=n}
  if(offset!==bytes||createHash('sha256').update(content).digest('hex')!==archiveSha)throw fail('插件服务文件已变化，请重新导入',403);
  return content;
 }finally{closeSync(fd)}
}
export function extensionTemp(dataDir,name){
 const base=noLinks(dataDir,path.join(dataDir,name));
 return noLinks(base,path.join(base,String(process.pid)));
}
export async function pruneExtensionTemp(dataDir,name){
 const root=extensionTemp(dataDir,name),base=path.dirname(root);
 const entries=await fs.readdir(base,{withFileTypes:true}).catch(()=>[]);
 for(const item of entries.slice(0,100)){
  if(!item.isDirectory()||!/^\d{1,10}$/.test(item.name)||item.name===path.basename(root))continue;
  const pid=Number(item.name);if(pid<1||pid>2147483647)continue;
  try{process.kill(pid,0);continue}catch(e){if(e.code!=='ESRCH')continue}
  const folder=noLinks(base,path.join(base,item.name));
  if(path.dirname(folder)===base)await fs.rm(folder,{recursive:true,force:true}).catch(()=>{});
 }
}

export class ExtensionPackages{
 constructor(service){
  this.s=service;this.staged=new Map();this.active=new Set();this.publishers=new Map();this.releasePublishers=new Set();
  void pruneExtensionTemp(service.dataDir,'extension-imports').catch(()=>{});
  const official=path.join(service.root,'extension-publishers.json');
  for(const file of [official,path.join(service.dataDir,'extension-trust.json')]){
   try{
    const info=lstatSync(file);if(!info.isFile()||info.size>32000)continue;
    for(const [fingerprint,pem] of Object.entries(JSON.parse(readFileSync(file,'utf8'))).slice(0,32)){
     try{const key=createPublicKey(pem);
      if(key.asymmetricKeyType==='ed25519'&&publisherId(key)===fingerprint){this.publishers.set(fingerprint,key);if(file===official)this.releasePublishers.add(fingerprint)}
     }catch{}
    }
   }catch{}
  }
 }
 check(d,pkg){
  const native=nativeExtension(d);
  if(!d||!['tongpin-service-package-v1','tongpin-panel-package-v1'].includes(d.format)||!id.test(d.plugin)||!sha.test(d.pluginSha)||
     (native?(!id.test(d.service)||!sha.test(d.archiveSha)||!Number.isSafeInteger(d.bytes)||d.bytes<1||d.bytes>maxServiceArchive||typeof d.media!=='boolean'):(d.service!==''||d.archiveSha!==''||d.bytes!==0||d.media!==false))||
     !/^[A-Za-z0-9_-]{86}$/.test(d.signature||'')||!this.publishers.has(d.publisher)||
     !verify(null,Buffer.from(extensionPayload(d)),this.publishers.get(d.publisher),Buffer.from(d.signature,'base64url')))throw fail('插件签名无效，或发布者未受信任',403);
  if(pkg&&(d.plugin!==pkg.value.id||d.pluginSha!==pkg.sha256||(native?(!pkg.value.panel?.webRoot||d.service!==pkg.value.permissions.services?.[0]):!!pkg.value.panel?.webRoot)))throw fail('插件清单、页面与签名不匹配，请重新解压完整插件',403);
  return d;
 }
 installed(folder,pkg){
  if(!folder)return null;
  try{
   const metadata=noLinks(folder,path.join(folder,descriptorName)),archive=noLinks(folder,path.join(folder,archiveName));
   if(!lstatSync(metadata).isFile()||lstatSync(metadata).size>4096)return null;
   const d=this.check(JSON.parse(readFileSync(metadata,'utf8')),pkg);
   if(!nativeExtension(d))return{descriptor:d};
   const entry=lstatSync(archive);
   if(!entry.isFile()||entry.size!==d.bytes)return null;
   return{descriptor:d,archive};
  }catch{return null}
 }
 async stage(owner,header,stream,onProgress){
  if(typeof header!=='string'||!/^[A-Za-z0-9_-]{1,5400}$/.test(header))throw fail('插件服务清单无效');
  let d;try{d=this.check(JSON.parse(Buffer.from(header,'base64url')))}catch(e){throw fail(e.status?e.message:'插件服务清单无效',e.status)}
  if(!nativeExtension(d))throw fail('此签名清单无需上传服务文件');
  if(this.active.has(owner))throw fail('已有插件服务正在上传',429);
  if(this.active.size>=4)throw fail('插件服务上传过多，请稍后',429);
  const root=extensionTemp(this.s.dataDir,'extension-imports');
  const ticket=randomUUID(),file=noLinks(root,path.join(root,ticket+'.zip'));
  this.active.add(owner);
  try{
   await fs.mkdir(root,{recursive:true});
   for(const [key,item] of this.staged)if(item.owner===owner||item.until<Date.now())this.discard(key);
   const hash=createHash('sha256');let length=0;
   const bounded=new Transform({transform(chunk,_enc,done){length+=chunk.length;if(length>d.bytes){done(fail('插件服务文件超过清单大小',413));return}hash.update(chunk);onProgress?.(length);done(null,chunk)}});
   await pipeline(stream,bounded,createWriteStream(file,{flags:'wx',mode:0o600}),{signal:AbortSignal.timeout(120000)});
   if(length!==d.bytes||hash.digest('hex')!==d.archiveSha)throw fail('插件服务文件校验失败',403);
   const timeout=setTimeout(()=>this.discard(ticket),300000);timeout.unref();
   this.staged.set(ticket,{owner,descriptor:d,archive:file,until:Date.now()+300000,timeout});
   return{ticket};
  }catch(e){await fs.rm(file,{force:true}).catch(()=>{});throw e}finally{this.active.delete(owner)}
 }
 use(owner,ticket,pkg){
  const item=this.staged.get(ticket);
  if(!item||item.owner!==owner||item.until<Date.now())throw fail('插件服务上传已失效，请重新导入');
  this.check(item.descriptor,pkg);
  return (folder,moved)=>{
   if(moved){
    const selected=this.installed(folder,pkg);
    if(!selected||selected.descriptor.archiveSha!==item.descriptor.archiveSha)throw fail('拖入的插件服务已变化，请重新导入',403);
    verifiedArchive(selected);
    return;
   }
   mkdirSync(folder,{recursive:true});
   writeFileSync(noLinks(folder,path.join(folder,descriptorName)),JSON.stringify(item.descriptor));
   copyFileSync(item.archive,noLinks(folder,path.join(folder,archiveName)));
  };
 }
 usePanel(descriptor,pkg){
  const d=this.check(descriptor,pkg);
  if(nativeExtension(d))throw fail('必须上传完整插件服务');
  return(folder,moved)=>{
   const metadata=noLinks(folder,path.join(folder,descriptorName));
   if(moved){
    const selected=this.installed(folder,pkg);
    if(!selected||selected.descriptor.signature!==d.signature||existsSync(path.join(folder,archiveName)))throw fail('拖入的控制台签名已变化',403);
   }else writeFileSync(metadata,JSON.stringify(d));
  };
 }
 discard(ticket){const item=this.staged.get(ticket);if(!item)return;this.staged.delete(ticket);clearTimeout(item.timeout);void fs.rm(item.archive,{force:true}).catch(()=>{})}
 close(){for(const ticket of this.staged.keys())this.discard(ticket)}
}
export function streamExtensionArchive(item,req,res){
 if(!item?.archive)throw fail('本机未安装完整的插件服务',404);
 res.writeHead(200,{'Content-Type':'application/zip','Content-Length':String(item.descriptor.bytes),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 return pipeline(createReadStream(item.archive),res);
}
