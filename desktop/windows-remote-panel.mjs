import path from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {X509Certificate} from 'node:crypto';
import {PanelAuth} from '../linux/auth.mjs';
import {atomicJSON} from './storage-location.mjs';
import {listenHTTPS,localOrigins,mappedURL,mapping,stopListener,tlsOptions} from './mapped-listener.mjs';

const defaults={enabled:false,port:8443,externalPort:8443,address:'',certificatePath:'',keyPath:''};
const fail=(status,message)=>Object.assign(Error(message),{status});

export class WindowsRemotePanel {
 constructor(panel){
  this.panel=panel;
  this.service=panel.service;
  this.file=path.join(this.service.dataDir,'remote-panel.json');
  this.auth=new PanelAuth(this.service.dataDir);
  this.settings={...defaults};
  this.error='';
  this.retiring=new Set();
  try{
   const saved=JSON.parse(readFileSync(this.file,'utf8'));
   this.settings={...mapping(saved),enabled:saved.enabled===true};
  }catch(error){if(error.code!=='ENOENT')this.error='远程管理配置无法读取，请在本机面板重新保存';}
 }

 status(){
  return {...this.settings,configured:existsSync(this.auth.file),running:!!this.server,
   url:this.settings.enabled?mappedURL(this.settings):'',fingerprint:this.fingerprint||'',error:this.error};
 }

 authenticate(req){
  const token=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'')?.[1];
  if(!token)throw fail(401,'请登录远程管理');
  return this.auth.tokenSession(token);
 }

 async login(req,password){return {token:(await this.auth.login(password,req.socket.remoteAddress||'')).token};}

 async start(){
  if(!this.settings.enabled)return;
  try{await this.configure(this.settings);}
  catch(error){this.error=error.message;}
 }

 async configure(data={}){
  const next={...mapping({...this.settings,...data}),enabled:data.enabled===true};
  if(data.password&& (typeof data.password!=='string'||data.password.length<12||data.password.length>256))
   throw fail(400,'管理密码需要 12–256 个字符');
  if(next.enabled&&!next.address)throw fail(400,'请填写远程访问的公网 IP 或域名');
  if(next.enabled&&!data.password&&!existsSync(this.auth.file))throw fail(400,'首次启用需要设置管理密码');
  if(next.enabled)this.panel.checkMappedPort(next,'remote');
  const previous=this.server;
  const previousPort=this.settings.port;
  let replacement,options;
  try{
   if(next.enabled){
    options=tlsOptions(this.service,next);
    if(!previous||next.port!==previousPort)
     replacement=await listenHTTPS(next.port,options,(req,res)=>void this.handle(req,res));
   }
   if(data.password)await this.auth.setPassword(data.password);
   else if(next.enabled&&!this.auth.value)await this.auth.initialize();
   if(next.enabled&&previous&&!replacement)previous.setSecureContext(options);
   atomicJSON(this.file,next);
  }catch(error){await stopListener(replacement,true);throw error;}
  this.settings=next;
  this.origins=localOrigins(this.service,next);
  this.origins.add(mappedURL(next));
  this.server=next.enabled?(replacement||previous):null;
  this.fingerprint=options?new X509Certificate(options.cert).fingerprint256:'';
  this.error='';
  if(previous&&this.server!==previous){
   this.retiring.add(previous);
   void stopListener(previous).then(()=>this.retiring.delete(previous));
  }
  const result=this.status();
  if(result.running)console.log('[管理] 远程 HTTPS · '+result.url);
  return result;
 }

 async handle(req,res){
  try{
   const {settings}=this;
   if(!settings.enabled||req.socket.localPort!==settings.port)throw fail(404,'远程管理未启用');
   const host=req.headers.host,origin='https://'+host;
   if(!this.origins.has(origin))throw fail(403,'管理入口地址无效');
   await this.panel.handle(req,res,{origin,remote:true});
  }catch(error){
   if(res.headersSent)res.destroy();
   else this.panel.json(res,{error:error.message},error.status||500);
  }
 }

 async close(){
  for(const server of this.retiring)server.closeAllConnections();
  const server=this.server;
  this.server=null;
  await stopListener(server,true);
 }
}
