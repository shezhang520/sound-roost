import {randomBytes, timingSafeEqual} from 'node:crypto';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {PanelFiles} from '../linux/files.mjs';
import {atomicJSON} from './storage-location.mjs';
import {WindowsRemotePanel} from './windows-remote-panel.mjs';

const assets = new Map([
 ['/','terminal.html'], ['/terminal.js','terminal.js'], ['/terminal.css','terminal.css'],
 ['/admin.css','admin.css'], ['/workspace.css','workspace.css'], ['/linux.css','linux.css'],
 ['/favicon.svg','favicon.svg'], ['/license.txt','license.txt']
]);
const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.txt':'text/plain'};
const runtimeRoutes = new Set([
 '/robot-page','/robot-page.js','/robot-hub-state','/robot-state','/robot-audio','/robot-plugin-frame',
 '/robot-plugin-package','/robot-plugin-state','/robot-plugin-rpc','/plugin-window','/plugin-window-state',
 '/plugin-window-rpc','/plugin-window.js','/plugin-window.css','/robot-audio-player.js',
 '/music-encoder-worker.js','/music-center-player.js','/music-receiver-player.js','/music-receiver-worker.js','/audio-capture.js'
]);
const problem = (status, message) => Object.assign(Error(message), {status});
const newKey = () => randomBytes(32).toString('base64url');
const publicPluginPages=new Set(['/plugin-window','/plugin-window-state','/plugin-window-rpc']);
const publicPluginAssets=new Set(['/plugin-window.js','/plugin-window.css']);

export class WindowsTerminalPanel {
 constructor(controller, {key = newKey(), preferredPort = 0, activate, stop} = {}) {
  this.controller = controller;
  this.service = controller.service;
  this.key = key;
  this.preferredPort = preferredPort;
  this.activate = activate;
  this.stop = stop;
  const root = this.service.dataDir;
  mkdirSync(path.join(root,'files'), {recursive:true});
  this.fileRuntime = {scratch:path.join(root,'.panel-uploads')};
  this.files = new PanelFiles(root, this.fileRuntime, {roots:['files']});
  this.localFile=path.join(root,'terminal-local-panel.json');
  this.localPort=0;
  try{
   const {port}=JSON.parse(readFileSync(this.localFile,'utf8'));
   if(Number.isInteger(port)&&port>0&&port<=65535)this.localPort=port;
  }catch{}
  this.preferredPort=this.localPort||preferredPort;
  this.servicesFile=path.join(root,'terminal-services.json');
  try{controller.channelsEnabled=JSON.parse(readFileSync(this.servicesFile,'utf8')).channels!==false;}catch{}
  this.remote=new WindowsRemotePanel(this);
  this.operation=Promise.resolve();
  this.downloads = new Map();
  this.methods = new Set([
   ...this.service.serverMethods, 'languagePreference','info','restart','storageInfo','storageConfigure','attachmentStorage',
   'storageChoose','maintenanceInfo','maintenanceConfigure','maintenanceScan','roomMusic',
   'robotsDocs','robotsExample','robotsInspect','robotsList','robotsInstall','robotsReload','robotsRemove',
   'robotsAttach','robotsDetach','robotsExport','robotsFolder','robotsSettings','robotsDebug','robotsPolicy','robotsPanel',
   'serverRemoteStatus','serverRemoteConfigure','serverLocalPanelStatus','serverLocalPanelConfigure'
  ]);
 }

 url() { return this.service.gatewayOrigin+'/#'+this.key; }

 reserves(port) {
  return this.controller.main.settings.port===port || this.remote.settings.enabled&&this.remote.settings.port===port ||
   !!this.service.db.prepare('SELECT 1 FROM server_channel_ports WHERE port=?').get(port);
 }

 checkServicePort(config){
  if(this.localPort===config.port||this.service.gatewayOrigin&&Number(new URL(this.service.gatewayOrigin).port)===config.port)
   throw problem(409,'该 TCP 端口正用于本机管理页');
  const remote=this.remote.settings;
  if(remote.enabled&&(remote.port===config.port||remote.externalPort===config.externalPort))
   throw problem(409,'远程管理需要独立的 TCP 端口和映射端口');
  return config;
 }

 checkMappedPort(config){
  const main=this.controller.main.settings;
  if(main.port===config.port||main.externalPort===config.externalPort||
     this.localPort===config.port||this.service.gatewayOrigin&&Number(new URL(this.service.gatewayOrigin).port)===config.port||
     this.service.db.prepare('SELECT 1 FROM server_channel_ports WHERE port=? OR external_port=?').get(config.port,config.externalPort))
   throw problem(409,'远程管理需要独立的 TCP 端口和映射端口');
 }

 enqueue(run){
  if(this.closing)throw problem(503,'服务端正在关闭');
  const next=this.operation.catch(()=>{}).then(run);
  this.operation=next;
  return next;
 }

 status(state=this.controller.status()){
  return {...state,remoteRunning:!!this.remote.server};
 }

 localStatus(){
  const actualPort=Number(new URL(this.service.gatewayOrigin).port);
  return {port:this.localPort,actualPort,restartRequired:!!this.localPort&&this.localPort!==actualPort};
 }

 configureLocal(port){
  if(!Number.isInteger(port)||port<0||port>65535)throw problem(400,'本机管理端口须为 0–65535 的整数');
  if(port&&this.reserves(port))
   throw problem(409,'本机管理端口与已配置的服务端口重复');
  atomicJSON(this.localFile,{port});
  this.localPort=port;
  return this.localStatus();
 }

 apply(settings,choice={}){
  return this.enqueue(async()=>{
   const channels=choice?.channels??this.controller.channelsEnabled;
   const main=choice?.main??settings?.enabled??this.controller.main.settings.enabled;
   if(![channels,main].every(value=>typeof value==='boolean'))throw problem(400,'服务开关无效');
   const state=await this.activate({...settings,enabled:main},channels);
   atomicJSON(this.servicesFile,{channels});
   return this.status(state);
  });
 }

 authenticate(req) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '');
  if(!match || !timingSafeEqual(Buffer.from(match[1]), Buffer.from(this.key)))
   throw problem(401, '请打开 run.bat 中显示的本机管理链接');
 }

 json(res, value, status = 200) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(value ?? {}));
 }

 async body(req, limit) {
  try { return JSON.parse((await this.service.body(req, limit)).toString()); }
  catch(error) { if(error.status)throw error;throw problem(400,'管理请求格式无效'); }
 }

 async rpc(req,remote) {
  const value = await this.body(req, 2097152);
  const {method, args = []} = value || {};
  if(!this.methods.has(method) || !Array.isArray(args) || args.length>4)
   throw problem(403, '未开放的管理操作');
  if(method==='robotsInstall' && args[0]?.folder!==true)
   throw problem(400, '请导入完整的机器人插件文件夹');
  this.controller.session();
  if(method==='serverStatus')return this.status();
  if(method==='serverStart')return this.apply(...args);
  if(method==='serverRemoteStatus')return this.remote.status();
  if(method==='serverLocalPanelStatus')return this.localStatus();
  if(method==='serverLocalPanelConfigure')return this.enqueue(()=>this.controller.channels.exclusive(()=>this.configureLocal(args[0]?.port)));
  if(method==='serverRemoteConfigure')return this.enqueue(()=>this.controller.channels.exclusive(()=>this.remote.configure(args[0])));
  if(method==='robotsPanel'&&remote)return this.service.robots.panel(args[0],{remotePanel:true});
  if(method==='robotsFolder'){
   const user=await this.service.robots.user(), folder=this.service.robots.folder(user.id);
   mkdirSync(folder,{recursive:true});
   return {ok:true,path:folder};
  }
  if(method==='storageChoose'||method==='serverHomeOpen')throw problem(403,'请在浏览器面板中选择位置');
  return this.service[method](...args);
 }

 issueDownload(file) {
  const now = Date.now();
  for(const [token, ticket] of this.downloads)if(ticket.expires<now)this.downloads.delete(token);
  if(this.downloads.size>=64)throw problem(429,'请稍后再下载');
  const token = newKey();
  this.downloads.set(token,{file,expires:now+20000});
  return {url:'/panel/files/download?'+new URLSearchParams({ticket:token})};
 }

 async handle(req, res, {origin=this.service.gatewayOrigin,remote=false}={}) {
  const url = new URL(req.url, origin);
  const route = url.pathname;
  // The native robot runtime has its own per-runtime authorization tickets.
  if(!remote&&(runtimeRoutes.has(route)||route.startsWith('/service-console/')))return false;
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  try {
   if(url.origin!==origin||!['GET','HEAD','POST'].includes(req.method)||
      req.headers.origin&&req.headers.origin!==origin||req.method==='POST'&&req.headers.origin!==origin)
    throw problem(403, '管理请求来源无效');
   if(req.method==='GET'||req.method==='HEAD'){
    const asset = assets.get(route)||(remote&&publicPluginAssets.has(route)?route.slice(1):null);
    if(asset){
     const content = readFileSync(path.join(this.service.root,'public',asset));
     res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self' http://127.0.0.1:*; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
     res.writeHead(200,{'Content-Type':mime[path.extname(asset)]+'; charset=utf-8'});
     res.end(req.method==='HEAD'?undefined:content);
     return true;
    }
   }
   if(['same-site','cross-site'].includes(req.headers['sec-fetch-site']))
    throw problem(403,'管理请求来源无效');
   if(remote&&publicPluginPages.has(route)){
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    await this.service.robots.panels.native(req,res,url,origin);
    return true;
   }
   if(remote&&route.startsWith('/service-console/')){
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    await this.service.robots.consoles.request(req,res,url,origin,"'self'",{remotePanel:true});
    return true;
   }
   if(remote&&req.method==='POST'&&route==='/panel/api/login'){
    const data=await this.body(req,4096);
    this.json(res,await this.remote.login(req,data?.password));
    return true;
   }
   if(req.method==='GET'){
    if(route==='/panel/files/download'&&req.method==='GET'){
     const token = url.searchParams.get('ticket'), ticket = this.downloads.get(token);
     this.downloads.delete(token);
     if(!ticket||ticket.expires<Date.now())throw problem(403,'请在文件管理页面重新下载');
     await this.files.download(ticket.file,req,res);
     return true;
    }
   }
   const check=()=>remote?this.remote.authenticate(req):this.authenticate(req);
   const session=check();
   const file = url.searchParams.get('path') || '';
   switch(req.method+' '+route){
    case 'GET /panel/api/session':
     this.json(res,{methods:[...this.methods],language:this.service.languagePreference().language});
     break;
    case 'POST /panel/api/rpc': this.json(res,await this.rpc(req,remote));break;
    case 'POST /panel/api/logout':
     if(remote)this.remote.auth.logout(session);
     this.json(res,{ok:true});
     break;
    case 'POST /panel/api/stop':
     res.once('finish',()=>setImmediate(this.stop));
     this.json(res,{ok:true});
     break;
    case 'GET /panel/api/files': this.json(res,await this.files.list(file));break;
    case 'POST /panel/api/files/action': this.json(res,await this.files.action(await this.body(req,300000)));break;
    case 'POST /panel/api/files/upload': this.json(res,await this.files.upload(file,req,check));break;
    case 'POST /panel/api/files/ticket': {
     const {path:file} = await this.body(req,8192);
     await this.files.resolve(file);
     this.json(res,this.issueDownload(file));
     break;
    }
    case 'POST /panel/api/releases':
     this.json(res,await this.service.releases.publish(req,url.searchParams.get('notes')||''));
     break;
    case 'POST /panel/api/plugin-service': this.json(res,await this.service.robotsStageService(req));break;
    case 'GET /panel/api/plugin-service': await this.service.robotsServiceDownload(url.searchParams.get('id'),req,res);break;
    default: throw problem(404, '页面不存在');
   }
  } catch(error) {
   if(res.headersSent)res.destroy();
   else this.json(res,{error:String(error.message || '管理操作失败').slice(0,400)},error.status||500);
  }
  return true;
 }

 async close(){
  this.closing=true;
  await this.operation.catch(()=>{});
  await this.remote.close();
 }
}
