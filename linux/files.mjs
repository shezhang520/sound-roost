import fs from'node:fs/promises';import{createWriteStream,createReadStream}from'node:fs';import{pipeline}from'node:stream/promises';import{Transform}from'node:stream';import path from'node:path';import{randomUUID}from'node:crypto';
const fail=(s,status=400)=>Object.assign(Error(s),{status}),roots=['files','plugins','mainserver','pindao'];
export class PanelFiles{
 constructor(root,runtime,{roots:directories=roots}={}){this.root=path.resolve(root);this.roots=directories;this.runtime=runtime;this.active=0;this.uploads=runtime.activeUploads=new Set()}
 async resolve(value,{write=false}={}){if(typeof value!=='string'||value.length>1500||value.includes('\\')||/[\x00-\x1f]/.test(value)||value.startsWith('/'))throw fail('文件路径无效');const parts=value.split('/').filter(Boolean);if(!parts.length||!this.roots.includes(parts[0])||parts.some(v=>v==='.'||v==='..'||v.startsWith('.')||Buffer.byteLength(v)>240||process.platform==='win32'&&(/[<>:"|?*]/.test(v)||/[. ]$/.test(v)||/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(v))))throw fail('路径超出服务资料目录',403);if(write&&parts[0]!=='files')throw fail('频道和插件资料由专用管理页面维护；通用上传和编辑请使用工作文件夹',403);let at=this.root;for(const part of parts){at=path.join(at,part);let stat;try{stat=await fs.lstat(at)}catch(e){if(e.code==='ENOENT')continue;throw e}if(stat.isSymbolicLink())throw fail('文件管理器不跟随符号链接',403)}if(!at.startsWith(this.root+path.sep))throw fail('文件路径越界',403);return at}
 protected(name){return name.startsWith('.')||/(?:\.sqlite(?:-wal|-shm)?|\.db|\.dpapi|\.pem|\.key)$/i.test(name)||['panel-auth.json','server-owner.json','remembered-session.dpapi'].includes(name)}
 async list(value=''){if(!value)return{path:'',entries:this.roots.map(name=>({name,directory:true,readonly:name!=='files'}))};const dir=await this.resolve(value),rows=await fs.readdir(dir,{withFileTypes:true});if(rows.length>10000)throw fail('目录内容过多，请使用终端处理',413);const entries=[];for(const row of rows){if(row.name.startsWith('.'))continue;const stat=await fs.lstat(path.join(dir,row.name));entries.push({name:row.name,directory:row.isDirectory(),link:row.isSymbolicLink(),locked:this.protected(row.name)||row.isSymbolicLink(),readonly:value.split('/')[0]!=='files',bytes:stat.size,modified:stat.mtimeMs})}entries.sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name));return{path:value,entries}}
 async download(value,req,res){const file=await this.resolve(value);if(this.protected(path.basename(file)))throw fail('私密或运行中的数据库不提供网页下载',403);const stat=await fs.lstat(file);if(!stat.isFile())throw fail('请选择普通文件');res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':stat.size,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(path.basename(file)),'X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"});const stream=createReadStream(file);res.once('close',()=>stream.destroy());await pipeline(stream,res)}
 async upload(value,req,checkAuth=()=>{}){
  if(this.active>=2)throw fail('同时最多上传两个文件',429);
  this.active++;
  const temp=path.join(this.runtime.scratch,'admin-upload-'+randomUUID()+'.part');
  let bytes=0,checked=0;
  try{
   const target=await this.resolve(value,{write:true}),parent=path.dirname(target);
   if(this.protected(path.basename(target)))throw fail('请使用普通文件名');
   if(!(await fs.stat(parent)).isDirectory())throw fail('上传目录不存在');
   await fs.mkdir(this.runtime.scratch,{recursive:true,mode:0o700});
   if((await fs.lstat(this.runtime.scratch)).isSymbolicLink())throw fail('上传工作目录不能是链接',403);
   this.uploads.add(temp);
   const counter=new Transform({transform:(chunk,_,done)=>{
    try{checkAuth()}catch(e){done(e);return}
    bytes+=chunk.length;
    if(bytes>20*1024**3){done(fail('单次管理上传上限 20GB',413));return}
    if(bytes-checked>64*1024**2){
     checked=bytes;fs.statfs(parent).then(s=>done(s.bavail*s.bsize<64*1024**2?fail('服务器磁盘空间不足',507):null,chunk),done);
    }else done(null,chunk);
   }});
   await pipeline(req,counter,createWriteStream(temp,{flags:'wx',mode:0o600}));
   checkAuth();
   await this.resolve(value,{write:true});
   try{await fs.link(temp,target)}catch(e){if(e.code==='EEXIST')throw fail('同名文件已存在，请重命名后上传',409);throw e}
   return{name:path.basename(target),bytes};
  }finally{
   this.active--;
   if(this.uploads.delete(temp))await fs.unlink(temp).catch(()=>{});
  }
 }
 async action({action,path:value,name,text}={}){if(action==='read'){const file=await this.resolve(value);if(this.protected(path.basename(file)))throw fail('此文件受保护',403);const stat=await fs.stat(file);if(!stat.isFile()||stat.size>262144)throw fail('仅支持预览 256KB 以内的文本文件',413);const bytes=await fs.readFile(file);if(bytes.includes(0))throw fail('二进制文件请下载查看');return{text:bytes.toString('utf8')}}const file=await this.resolve(value,{write:true});if(value==='files')throw fail('不能修改工作文件夹根目录');if(this.protected(path.basename(file)))throw fail('此文件受保护',403);if(action==='mkdir'){await fs.mkdir(file,{mode:0o700});return{ok:true}}if(action==='delete'){const stat=await fs.lstat(file);if(stat.isDirectory())await fs.rmdir(file);else await fs.unlink(file);return{ok:true}}if(action==='rename'){if(typeof name!=='string'||!name||/[\/\\]/.test(name)||this.protected(name))throw fail('请使用普通文件名');const next=await this.resolve(value.split('/').slice(0,-1).concat(String(name||'')).join('/'),{write:true});if(await fs.lstat(next).then(()=>true,()=>false))throw fail('同名文件已存在',409);await fs.rename(file,next);return{ok:true}}if(action==='write'){if(typeof text!=='string'||Buffer.byteLength(text)>262144||! /\.(?:txt|md|json|ya?ml|conf|ini|sh|js|py|toml|xml|csv|log)$/i.test(file))throw fail('只支持编辑 256KB 以内的文本文件');const stat=await fs.lstat(file);if(!stat.isFile())throw fail('请选择文件');const temp=path.join(path.dirname(file),'.edit-'+randomUUID()+'.part');try{await fs.writeFile(temp,text,{mode:stat.mode&0o777,flag:'wx'});await this.resolve(value,{write:true});await fs.rename(temp,file)}finally{await fs.unlink(temp).catch(()=>{})}return{ok:true}}throw fail('文件操作无效')}
}
