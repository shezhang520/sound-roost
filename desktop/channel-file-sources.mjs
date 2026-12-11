import {randomUUID,createHash} from 'node:crypto';
import {createReadStream,createWriteStream,existsSync,mkdirSync,readFileSync,readdirSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {checkUploadSpace} from './channel-retention.mjs';

const sourceLifetime=7*86400000;
const sourceRequestWait=12000;
export const sourceId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const sourceError=(message,status=409)=>Object.assign(Error(message),{status});
const offline=()=>sourceError('原件在发送者的电脑，请等对方在此频道上线后再试',503);
const quietUnlink=file=>{try{unlinkSync(file)}catch{}};

export class ChannelFileSources{
 constructor(service){
  this.service=service;
  this.root=path.join(service.dataDir,'shared-channel-originals');
  this.records=new Map();
  this.jobs=new Map();
  this.pollers=new Map();
  this.abort=new AbortController();
  for(const file of existsSync(this.root)?readdirSync(this.root):[]){
   const id=file.endsWith('.json')?file.slice(0,-5):'';
   if(!sourceId.test(id))continue;
   try{
    const record=JSON.parse(readFileSync(this.meta(id),'utf8'));
    if(record.id===id&&typeof record.account==='string'&&typeof record.server==='string'&&Number.isSafeInteger(record.expires))this.records.set(id,record);
   }catch{}
  }
  if(this.records.size)this.sweep();
  this.timer=setInterval(()=>void this.poll().catch(()=>{}),2500);this.timer.unref();
  this.sweeper=setInterval(()=>this.sweep(),60000);this.sweeper.unref();
 }
 meta(id){return path.join(this.root,id+'.json')}
 bytes(id){return path.join(this.root,id+'.bin')}
 forget(id){this.records.delete(id);quietUnlink(this.bytes(id));quietUnlink(this.meta(id));}
 sweep(){
  const now=Date.now();
  for(const record of this.records.values())if(record.expires<=now)this.forget(record.id);
  for(const [key,time] of this.pollers)if(now-time>60000)this.pollers.delete(key);
 }
 close(){
  clearInterval(this.timer);clearInterval(this.sweeper);
  this.abort.abort();
  for(const job of this.jobs.values())job.finish(sourceError('频道服务已停止',503));
 }
 async save(req,{account,server,room,maxBytes},register,imageType,makeThumb){
  const id=randomUUID(),file=this.bytes(id),length=Number(req.headers['content-length']);
  mkdirSync(this.root,{recursive:true});
  checkUploadSpace(this.root,Number.isFinite(length)?length:0);
  const hash=createHash('sha256');
  let size=0,first=Buffer.alloc(0),nextDiskCheck=8*1024*1024;
  const root=this.root;
  const count=new Transform({transform(chunk,_encoding,done){
   size+=chunk.length;
   if(Number.isFinite(maxBytes)&&size>maxBytes){done(sourceError('群文件空间已满，请清理群文件后再试',507));return;}
   if(!Number.isSafeInteger(size)){done(sourceError('文件大小无效',413));return;}
   if(size>=nextDiskCheck){try{checkUploadSpace(root);nextDiskCheck=size+8*1024*1024;}catch(error){done(error);return;}}
   hash.update(chunk);if(first.length<32)first=Buffer.concat([first,chunk.subarray(0,32-first.length)]);
   done(null,chunk);
  }});
  try{
   await pipeline(req,count,createWriteStream(file,{flags:'wx'}),{signal:this.abort.signal});
   const sha256=hash.digest('hex'),mime=imageType(first)||'application/octet-stream';
   const record={id,account,server,room,size,expires:Date.now()+sourceLifetime};
   writeFileSync(this.meta(id),JSON.stringify(record),{flag:'wx'});
   this.records.set(id,record);
   const thumb=mime.startsWith('image/')&&size<=32*1024*1024?await makeThumb(file,mime).catch(()=>null):null;
   const result=await register({id,size,sha256,mime,...(thumb?.length?{thumb:thumb.toString('base64')}:{})},file);
   if(result.file?.archived)this.forget(id);
   return result;
  }catch(error){
   this.forget(id);
   if(error.code==='ENOSPC')throw sourceError('发送者电脑的空间不足，请清理空间后重试',507);
   throw error;
  }
 }
 async poll(){
  if(this.polling||this.abort.signal.aborted||!this.records.size)return;
  const service=this.service,where=service.channelPresence,target=where?.target;
  if(!target||target!==service.target||!where.local||!where.room)return;
  const cookie=service.jars.get(target.fp);
  if(!cookie||![...this.records.values()].some(row=>row.account===where.local&&row.server===target.fp&&row.room===where.room&&row.expires>Date.now()))return;
  this.polling=true;
  try{
   const room=new URLSearchParams({room:where.room});
   const response=await service.remoteRequest(target,'/api/files/source-requests?'+room,{method:'GET',cookie,timeout:3500});
   if(response.status!==200||service.target!==target)return;
   const {requests}=JSON.parse(response.body);
   for(const job of (requests||[]).slice(0,1)){
    if(service.target!==target)break;
    const record=this.records.get(job.id),file=record&&this.bytes(record.id);
    if(!record||record.account!==where.local||record.server!==target.fp||record.room!==where.room||record.expires<=Date.now()
     ||!sourceId.test(job.token)||!Number.isSafeInteger(job.start)||!Number.isSafeInteger(job.end)||job.start<0||job.start>job.end||job.end>=record.size)continue;
    try{if(statSync(file).size!==record.size)continue;}catch{continue;}
    await this.send(target,cookie,where.room,job,file).catch(()=>{});
   }
  }finally{this.polling=false;}
 }
 async send(target,cookie,room,job,file){
  const endpoint='/api/files/source-reply?'+new URLSearchParams({room,job:job.token});
  await new Promise((resolve,reject)=>{
   const upstream=https.request({hostname:target.address,port:target.port,agent:target.agent,path:endpoint,method:'POST',signal:this.abort.signal,
    headers:{Cookie:cookie,'Content-Length':job.end-job.start+1,'Content-Type':'application/octet-stream'}},response=>{
    response.resume();response.on('end',()=>response.statusCode===200?resolve():reject(offline()));response.on('error',reject);
   });
   upstream.setTimeout(20000,()=>upstream.destroy(offline()));
   upstream.on('error',reject);
   pipeline(createReadStream(file,{start:job.start,end:job.end}),upstream,{signal:this.abort.signal}).catch(reject);
  });
 }
 available(room,user,id){
  const own=this.records.get(id);
  return own?.server==='local'&&own.account===user&&own.room===room&&own.expires>Date.now()&&existsSync(this.bytes(id))
   ||Date.now()-(this.pollers.get(room+':'+user)||0)<10000;
 }
 waiting(room,user){
  this.pollers.set(room+':'+user,Date.now());
  return [...this.jobs.values()].filter(job=>!job.started&&job.file.user_id===user&&job.file.room_id===room)
   .map(job=>({id:job.file.id,token:job.token,start:job.start,end:job.end}));
 }
 async download(req,res,{file,user,external,ip,start,end,headers,validate,status}){
  const local=this.records.get(file.id);
  if(local?.server==='local'&&local.account===file.user_id&&local.room===file.room_id&&local.expires>Date.now()&&existsSync(this.bytes(file.id))){
   res.writeHead(status,headers);
   await pipeline(createReadStream(this.bytes(file.id),{start,end}),res,{signal:this.abort.signal});
   return;
  }
  if(this.jobs.size)throw sourceError('已有原件正在传输，请稍后再试',429);
  if(!this.available(file.room_id,file.user_id,file.id))throw offline();
  const token=randomUUID();
  return new Promise((resolve,reject)=>{
   const finish=error=>{
    if(!this.jobs.delete(token))return;
    clearTimeout(timer);
    res.removeListener('close',closed);
    if(error&&res.headersSent){res.destroy();resolve();}
    else if(error)reject(error);
    else resolve();
   };
   const closed=()=>finish();
   const timer=setTimeout(()=>finish(offline()),sourceRequestWait);
   const begin=()=>{clearTimeout(timer);res.writeHead(status,headers);};
   res.once('close',closed);
   this.jobs.set(token,{token,req,res,file,user,external,ip,start,end,validate,begin,finish,started:false});
  });
 }
 async reply(req,token,room,user){
  const job=this.jobs.get(token);
  if(!job||job.started||job.file.room_id!==room||job.file.user_id!==user)
   throw sourceError('这次原件传输已结束',410);
  if(Number(req.headers['content-length'])!==job.end-job.start+1)throw sourceError('传输长度与请求不符',400);
  job.validate();
  job.started=true;job.begin();
  const controller=new AbortController();
  const abort=()=>controller.abort();
  job.res.once('close',abort);this.abort.signal.addEventListener('abort',abort,{once:true});
  const paced=this.service.files.limitTransfer(room);
  try{await pipeline(req,paced,job.res,{signal:controller.signal});job.finish();}
  catch(error){job.finish(error);throw error;}
  finally{job.res.removeListener('close',abort);this.abort.signal.removeEventListener('abort',abort);}
 }
}
