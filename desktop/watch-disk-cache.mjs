// Private, disposable playback cache. Never stores URLs, cookies or account data.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {noLinks} from './storage-location.mjs';
const MiB=1024*1024,FORMAT='tongpin-watch-cache-v1';
const alive=pid=>{try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}};
export async function cleanWatchCache(base,clean=false){
 let rows=[];try{rows=await fs.readdir(base,{withFileTypes:true})}catch{return{bytes:0,freed:0,count:0}}
 let bytes=0,freed=0,count=0;
 for(const row of rows){if(!row.isDirectory()||row.isSymbolicLink()||!/^run-[a-f0-9-]{36}$/.test(row.name))continue;try{
  const dir=noLinks(base,path.join(base,row.name)),raw=await fs.readFile(noLinks(dir,path.join(dir,'owner.json')),'utf8');if(raw.length>1024)continue;const owner=JSON.parse(raw);if(owner.format!==FORMAT||!Number.isSafeInteger(owner.pid)||owner.pid<=0||alive(owner.pid))continue;
  let size=0,valid=true;for(const f of await fs.readdir(dir,{withFileTypes:true})){if(!f.isFile()||f.isSymbolicLink()||!(/^[a-f0-9]{64}\.(bin|part)$/.test(f.name)||f.name==='owner.json')){valid=false;break}size+=(await fs.stat(noLinks(dir,path.join(dir,f.name)))).size}if(!valid)continue;
  bytes+=size;count++;if(clean){await fs.rm(dir,{recursive:true,force:true});freed+=size}
 }catch{}}
 return{bytes,freed,count};
}
export class WatchDiskCache{
 constructor(base,{limit=768*MiB,entryLimit=32*MiB,entryCountLimit=4096,minFree=1024*MiB}={}){
  this.base=path.resolve(base);this.limit=limit;this.entryLimit=entryLimit;this.entryCountLimit=entryCountLimit;this.minFree=minFree;this.bytes=0;this.reserved=0;this.entries=new Map();this.pending=new Set();this.reads=new Set();this.revoked=new Set();this.serial=Promise.resolve();this.closed=false;
  this.ready=(async()=>{await fs.mkdir(this.base,{recursive:true,mode:0o700});noLinks(path.dirname(this.base),this.base);await cleanWatchCache(this.base,true);if(this.closed)return;this.folder=noLinks(this.base,path.join(this.base,'run-'+randomUUID()));await fs.mkdir(this.folder,{mode:0o700});await fs.writeFile(path.join(this.folder,'owner.json'),JSON.stringify({format:FORMAT,pid:process.pid,created:Date.now()}),{mode:0o600})})().catch(()=>{this.disabled=true});
 }
 lock(fn){const p=this.serial.then(fn);this.serial=p.catch(()=>{});return p}
 async remove(key){const row=this.entries.get(key);if(!row)return;try{await fs.unlink(row.file)}catch(e){if(e.code!=='ENOENT')return}this.entries.delete(key);this.bytes-=row.bytes}
 async begin(key,ticket,length,headers,status,{prefetch=false}={}){
  await this.ready;if(this.closed||this.disabled||this.revoked.has(ticket))return null;
  const reserve=Number.isSafeInteger(length)&&length>0?length:this.entryLimit;if(reserve>this.entryLimit)return null;
  return this.lock(async()=>{
   if(this.closed||this.revoked.has(ticket))return null;
   try{const stat=await fs.statfs(this.folder);if(stat.bavail*stat.bsize<this.minFree+reserve)return null}catch{return null}
   for(const[k,row]of this.entries){if(this.bytes+this.reserved+reserve<=this.limit&&this.entries.size+this.pending.size<this.entryCountLimit)break;if(row.consumed)await this.remove(k)}
   if(this.bytes+this.reserved+reserve>this.limit||this.entries.size+this.pending.size>=this.entryCountLimit||this.entries.has(key)||[...this.pending].some(w=>w.key===key))return null;
   const id=createHash('sha256').update(key).digest('hex'),part=noLinks(this.folder,path.join(this.folder,id+'.part')),file=noLinks(this.folder,path.join(this.folder,id+'.bin'));let handle;try{handle=await fs.open(part,'wx',0o600)}catch{return null}
   this.reserved+=reserve;let size=0,finished=false;const cache=this;
   const writer={key,ticket,async write(chunk){if(finished)throw Error('cache closed');if(size+chunk.length>reserve)throw Error('cache limit');let at=0;while(at<chunk.length){const r=await handle.write(chunk,at,chunk.length-at);if(!r.bytesWritten)throw Error('cache write failed');at+=r.bytesWritten}size+=chunk.length},async finish(){
    if(finished)return;finished=true;try{await handle.close()}catch{}handle=null;await cache.lock(async()=>{cache.pending.delete(writer);cache.reserved-=reserve;if(cache.closed||cache.revoked.has(ticket)||!size||length>0&&size!==length){await fs.unlink(part).catch(()=>{});return}try{await fs.rename(part,file);cache.entries.set(key,{key,ticket,file,bytes:size,headers,status,consumed:!prefetch});cache.bytes+=size}catch{await fs.unlink(part).catch(()=>{})}});
   },async abort(){if(finished)return;finished=true;await handle?.close().catch(()=>{});handle=null;await cache.lock(async()=>{cache.pending.delete(writer);cache.reserved-=reserve;await fs.unlink(part).catch(()=>{})})}};
   this.pending.add(writer);return writer;
  });
 }
 async get(key,{consume=true}={}){
  await this.ready;return this.lock(async()=>{if(this.closed)return null;const row=this.entries.get(key);if(!row||row.retired)return null;let handle;try{handle=await fs.open(row.file,'r')}catch{await this.remove(key);return null}
  if(consume)row.consumed=true;this.entries.delete(key);this.entries.set(key,row);const stream=handle.createReadStream({autoClose:true});const tracked={key,ticket:row.ticket,stream,handle};this.reads.add(tracked);stream.once('close',()=>{this.reads.delete(tracked);if(row.retired)void this.lock(()=>this.entries.get(key)===row?this.remove(key):null)});return{stream,headers:row.headers,status:row.status}});
 }
 consume(key){const row=this.entries.get(key);if(row)row.consumed=true}
 reset(ticket){return this.lock(async()=>{for(const[k,row]of this.entries)if(row.ticket===ticket&&!row.consumed)await this.remove(k)})}
 // Retire local viewing data without cutting off a friend's current read. An
 // already-open response completes, then its file is removed on close.
 async discard(ticket){await this.ready;await Promise.allSettled([...this.pending].filter(w=>w.ticket===ticket).map(w=>w.abort()));await this.lock(async()=>{for(const[k,row]of this.entries)if(row.ticket===ticket){row.retired=true;if(![...this.reads].some(r=>r.key===k))await this.remove(k)}})}
 async drop(ticket){this.revoked.add(ticket);for(const r of this.reads)if(r.ticket===ticket)r.stream.destroy();await Promise.allSettled([...this.pending].filter(w=>w.ticket===ticket).map(w=>w.abort()));await this.lock(async()=>{for(const[k,row]of this.entries)if(row.ticket===ticket)await this.remove(k)});this.revoked.delete(ticket)}
 info(){return{enabled:!this.disabled&&!this.closed,bytes:this.bytes,reserved:this.reserved,limit:this.limit}}
 async close(){this.closed=true;await this.ready;for(const r of this.reads)r.stream.destroy();await Promise.allSettled([...this.pending].map(w=>w.abort()));await this.serial;await Promise.allSettled([...this.reads].map(r=>r.handle.close()));this.entries.clear();this.bytes=0;if(this.folder&&path.dirname(this.folder)===this.base)await fs.rm(noLinks(this.base,this.folder),{recursive:true,force:true,maxRetries:10,retryDelay:100}).catch(()=>{})}
}
