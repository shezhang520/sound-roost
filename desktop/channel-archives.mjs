import {createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {createReadStream,createWriteStream,existsSync,mkdirSync,renameSync,unlinkSync} from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {checkUploadSpace} from './channel-retention.mjs';
import {sourceId,sourceError as fail} from './channel-file-sources.mjs';

const prefix='TPFS1-';
const route='/channel-file-archive/';
const lifetime=7*86400000;
const proofTime=15*60000;
const hex64=/^[a-f0-9]{64}$/i;
const address=/^(?:[a-z0-9][a-z0-9.-]{0,252}|[a-f0-9:]{3,45})$/i;
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const read=value=>JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
const tag=(key,payload)=>createHmac('sha256',key).update(payload).digest('hex');
const rm=file=>{try{unlinkSync(file)}catch{}};

function parseCode(value){
 let endpoint;
 try{if(typeof value!=='string'||value.length>900||!value.startsWith(prefix))throw Error();endpoint=read(value.slice(prefix.length));}catch{throw fail('独立文件存储码无效',400);}
 const {host,port,fp,room,key}=endpoint;
 if(typeof host!=='string'||!address.test(host)||!Number.isInteger(port)||port<1||port>65535
  ||typeof fp!=='string'||!hex64.test(fp)||typeof room!=='string'||!sourceId.test(room)||typeof key!=='string'||!hex64.test(key))
  throw fail('独立文件存储码不完整',400);
 return {host,port,fp:fp.toUpperCase(),room,key};
}
const errorResponse=(res,status,error)=>{
 res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify({error}));
};
export function archiveRequestLocation(target,{action,id,size=0,sha256='',kind='',rate=512*1024}){
 const host=target.host.includes(':')?'['+target.host+']':target.host;
 const payload=encode({action,id,size,sha256,kind,rate,room:target.room,until:Date.now()+proofTime});
 return 'https://'+host+':'+target.port+route+action+'?ticket='+payload+'.'+tag(target.key,payload);
}

export class ChannelArchives{
 constructor(service,pin){this.service=service;this.db=service.db;this.pin=pin;this.active=new Set();this.abort=new AbortController();
  this.timer=setInterval(()=>{if(service.dedicated)try{this.sweep()}catch{}},60000);this.timer.unref();
 }
 close(){clearInterval(this.timer);this.abort.abort();}
 code(room,host,port,fp){
  if(!host)throw fail('请先配置文件服务器的外部入口',400);
  let key=this.db.prepare('SELECT secret FROM channel_archive_keys WHERE room_id=?').get(room)?.secret;
  if(!key){key=randomBytes(32).toString('hex');this.db.prepare('INSERT INTO channel_archive_keys(room_id,secret) VALUES(?,?)').run(room,key);}
  const value=prefix+encode({room,host,port,fp,key});
  parseCode(value);
  return {code:value};
 }
 binding(id,room){
  const row=this.db.prepare('SELECT config FROM channel_archive_targets WHERE id=? AND room_id=?').get(id,room);
  return row?JSON.parse(row.config):null;
 }
 configure(room,value){
  if(value==='')return '';
  const config=JSON.stringify(parseCode(value));
  const existing=this.db.prepare('SELECT id FROM channel_archive_targets WHERE room_id=? AND config=?').get(room,config);
  if(existing)return existing.id;
  const id=randomUUID();
  this.db.prepare('INSERT INTO channel_archive_targets(id,room_id,config) VALUES(?,?,?)').run(id,room,config);
  return id;
 }
 file(room,id){return path.join(this.service.location.root,'independent-file-archive',room,id+'.bin');}
 lookup(room,id){return this.db.prepare('SELECT * FROM channel_archive_objects WHERE room_id=? AND id=? AND expires>?').get(room,id,Date.now());}
 sweep(){
  const rows=this.db.prepare('SELECT room_id,id FROM channel_archive_objects WHERE expires<=? LIMIT 500').all(Date.now());
  for(const {room_id,id} of rows){
   if(!sourceId.test(room_id)||!sourceId.test(id))continue;
   try{
    const file=this.file(room_id,id);
    if(existsSync(file))unlinkSync(file);
    this.db.prepare('DELETE FROM channel_archive_objects WHERE room_id=? AND id=?').run(room_id,id);
   }catch{}
  }
 }
 authorize(u,method,scoped){
  const parts=(u.searchParams.get('ticket')||'').split('.');
  if(parts.length!==2||parts[0].length>1024||!hex64.test(parts[1]))throw fail('文件凭证无效',403);
  let value;try{value=read(parts[0]);}catch{throw fail('文件凭证无效',403);}
  if(!value||!sourceId.test(value.room)||!sourceId.test(value.id)||!Number.isSafeInteger(value.until)||value.until<Date.now()||value.until>Date.now()+2*proofTime
   ||u.pathname!==route+value.action||scoped&&value.room!==scoped)throw fail('文件凭证过期或不属于此频道',403);
  const secret=this.db.prepare('SELECT k.secret FROM channel_archive_keys k JOIN rooms r ON r.id=k.room_id WHERE k.room_id=? AND r.status=?').get(value.room,'active')?.secret;
  if(!secret||!timingSafeEqual(Buffer.from(tag(secret,parts[0]),'hex'),Buffer.from(parts[1],'hex')))throw fail('文件凭证校验失败',403);
  if(!(value.action==='put'&&method==='PUT'||value.action==='get'&&['GET','HEAD'].includes(method)||value.action==='preview'&&['GET','HEAD'].includes(method)||value.action==='delete'&&method==='DELETE'))throw fail('文件操作不可用',405);
  return value;
 }
 async serve(req,res,u,scoped){
  try{
   if(!this.service.dedicated)throw fail('独立文件存储仅由开服端提供',404);
   const ticket=this.authorize(u,req.method,scoped);
   const {room,id,action}=ticket,file=this.file(room,id);
   if(action==='put'){await this.put(req,res,ticket,file);return;}
   const load=()=>{
    const row=this.lookup(room,id);
    if(!row||!existsSync(file))throw fail('原件已过期或不存在',410);
    return row;
   };
   const row=load();
   if(action==='delete'){
    unlinkSync(file);this.db.prepare('DELETE FROM channel_archive_objects WHERE room_id=? AND id=?').run(room,id);res.writeHead(204);res.end();return;
   }
   if(action==='preview'){
    const kind=ticket.kind.match(/^(thumb|image|video|segment:(\d{1,5}))$/);
    if(!kind)throw fail('预览类型无效',400);
    const format=kind[2]===undefined?kind[1]:'segment';
    await this.service.files.previews.serve(req,res,row,file,format,kind[2],load);
    return;
   }
   let start=0,end=row.size-1,status=200;
   if(req.headers.range){
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if(!range)throw fail('下载范围无效',416);
    start=Number(range[1]);end=range[2]?Math.min(end,Number(range[2])):end;
    if(!Number.isSafeInteger(start)||start>end)throw fail('下载范围无效',416);
    status=206;
   }
   res.writeHead(status,{'Content-Type':'application/octet-stream','Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',...(status===206?{'Content-Range':'bytes '+start+'-'+end+'/'+row.size}:{})});
   if(req.method==='HEAD'||row.size===0)res.end();else await pipeline(createReadStream(file,{start,end}),res,{signal:this.abort.signal});
  }catch(error){if(res.headersSent||res.destroyed)res.destroy();else errorResponse(res,error.status||500,error.status?error.message:'独立文件存储暂时不可用');}
 }
 async put(req,res,ticket,file){
  const {room,id,size,sha256}=ticket;
  if(!Number.isSafeInteger(size)||size<0||Number(req.headers['content-length'])!==size||!hex64.test(sha256))throw fail('原件长度或校验无效',400);
  const old=this.lookup(room,id);
  if(old){
   if(old.size!==size||old.sha256!==sha256)throw fail('原件标识已经使用',409);
   req.resume();res.writeHead(200);res.end();return;
  }
  if(this.active.has(id)||this.active.size>=4)throw fail('文件存储端正在处理上传，请稍后再试',429);
  const mime=String(req.headers['x-tongpin-file-mime']||'application/octet-stream');
  const name=String(req.headers['x-tongpin-file-name']||'attachment');
  const folder=path.dirname(file),tmp=file+'.part-'+randomUUID();
  mkdirSync(folder,{recursive:true});checkUploadSpace(folder,size);
  this.service.files.reserveUpload(room,size);this.active.add(id);
  const hash=createHash('sha256');
  let count=0,stored=false;
  const verify=new Transform({transform(chunk,_encoding,done){count+=chunk.length;if(count>size){done(fail('原件长度超出约定值',413));return;}hash.update(chunk);done(null,chunk);}});
  try{
   await pipeline(req,this.service.files.limitTransfer(room,Math.min(ticket.rate||512*1024,this.service.files.storagePolicy(room).rate)),verify,createWriteStream(tmp,{flags:'wx'}),{signal:this.abort.signal});
   if(count!==size||hash.digest('hex')!==sha256)throw fail('原件长度或校验不一致',400);
   this.service.files.reserveUpload(room);
   if(!this.db.prepare('SELECT 1 FROM rooms WHERE id=? AND status=?').get(room,'active'))throw fail('文件存储频道已停止',410);
   renameSync(tmp,file);stored=true;
   this.db.prepare('INSERT INTO channel_archive_objects(room_id,id,name,mime,size,sha256,expires) VALUES(?,?,?,?,?,?,?)')
    .run(room,id,decodeURIComponent(name.slice(0,600)),mime.startsWith('image/')?mime:'application/octet-stream',size,sha256,Date.now()+lifetime);
   res.writeHead(200);res.end();
  }catch(error){rm(tmp);if(stored)rm(file);throw error;}
  finally{this.active.delete(id);this.service.files.releaseUpload(room,size);}
 }
 target(url,fp){
  let target;try{target=new URL(url);}catch{throw fail('独立文件存储地址无效',502);}
  if(target.protocol!=='https:'||target.username||target.password||!target.pathname.startsWith(route)||!hex64.test(fp))throw fail('独立文件存储地址无效',502);
  return {target,agent:this.pin(fp.toUpperCase())};
 }
 async request(url,fp,{method='GET',headers={},input}={},receive){
  const {target,agent}=this.target(url,fp);
  try{
   return await new Promise((resolve,reject)=>{
    const req=https.request(target,{method,agent,headers,signal:this.abort.signal},reply=>Promise.resolve(receive(reply)).then(resolve,reject));
    req.setTimeout(30000,()=>req.destroy(fail('独立文件存储连接超时',504)));req.on('error',reject);
    if(input)pipeline(input,req,{signal:this.abort.signal}).catch(reject);else req.end();
   });
  }finally{agent.destroy();}
 }
 async stage(plan,file){
  const headers={'Content-Length':plan.size,'Content-Type':'application/octet-stream','X-Tongpin-File-Mime':plan.mime,'X-Tongpin-File-Name':encodeURIComponent(plan.name)};
  await this.request(plan.url,plan.fp,{method:'PUT',headers,input:createReadStream(file)},async reply=>{
   const chunks=[];let n=0;for await(const chunk of reply){n+=chunk.length;if(n<4096)chunks.push(chunk);}
   if(reply.statusCode!==200){let data;try{data=JSON.parse(Buffer.concat(chunks))}catch{}throw fail(data?.error||'独立文件存储上传失败',reply.statusCode||502);}
  });
 }
 verify(target,id,size){
  return this.request(archiveRequestLocation(target,{action:'get',id}),target.fp,{method:'HEAD'},reply=>{
   reply.resume();
   if(reply.statusCode!==200||Number(reply.headers['content-length'])!==size)throw fail('独立存储端尚未收到这份原件，请重新发送',409);
  });
 }
 get(req,res,location,fp,filename){
  return this.request(location,fp,{method:req.method,headers:req.headers.range?{Range:req.headers.range}:{}},async reply=>{
   const headers={};
   for(const key of ['content-type','content-length','content-range','accept-ranges','cache-control','x-content-type-options'])if(reply.headers[key])headers[key]=reply.headers[key];
   if(filename&&reply.statusCode<300)headers['Content-Disposition']=filename;
   res.writeHead(reply.statusCode,headers);await pipeline(reply,res,{signal:this.abort.signal});
  });
 }
 remove(target,id){
  return this.request(archiveRequestLocation(target,{action:'delete',id}),target.fp,{method:'DELETE'},reply=>reply.resume());
 }
}
