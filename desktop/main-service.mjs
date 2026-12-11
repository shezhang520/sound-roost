import {readFileSync,writeFileSync,renameSync} from 'node:fs';import path from 'node:path';import {randomBytes} from 'node:crypto';import {FriendDirectory} from './friend-directory.mjs';import {directoryCode,parseDirectory} from './friend-protocol.mjs';
export const mainCode=target=>directoryCode(target).replace(/^TD1-/,'TM1-');
export function parseMain(code){if(!String(code).trim().startsWith('TM1-'))throw Error('请粘贴主服务管理页生成的 TM1- 连接码');return parseDirectory(String(code).trim().replace(/^TM1-/,'TD1-'))}
const port=v=>Number.isInteger(Number(v))&&Number(v)>=1&&Number(v)<=65535;
export class MainService{
 constructor(service,listeners){this.s=service;this.listeners=listeners;this.file=path.join(service.dataDir,'main-service.json');try{this.settings=JSON.parse(readFileSync(this.file,'utf8'))}catch{this.settings={enabled:true,address:service.settings.address||'',port:service.port===4790?4791:4790,externalPort:4790}}this.error=''}
 validate(value){if(typeof value.enabled!=='boolean'||!port(value.port)||!port(value.externalPort))throw Error('主服务端口需要是1–65535的整数');const address=String(value.address||'').trim();if(address.length>253||/[\s\/@?#\\]/.test(address))throw Error('主服务入口只填写IP或域名，不要带http://或路径');if(address){let u;try{u=new URL('http://'+(address.includes(':')&&!address.startsWith('[')?'['+address+']':address))}catch{throw Error('主服务映射IP或域名格式无效，不要包含端口')}if(u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)throw Error('入口中不要包含端口，请单独填写外部端口')}return{enabled:value.enabled,address:address.replace(/^\[|\]$/g,''),port:Number(value.port),externalPort:Number(value.externalPort)}}
 validateChannel(value){if(this.settings.enabled&&Number(value.port)===Number(this.settings.port))throw Error('频道监听端口不能与主服务端口相同（TCP '+this.settings.port+'）')}
 entry(){if(!this.directory||!this.settings.address)return null;return{address:this.settings.address,port:this.settings.externalPort,fp:this.s.fp}}
 target(){return{address:this.settings.address||this.s.localAddresses()[0]||'127.0.0.1',port:this.settings.address?this.settings.externalPort:this.settings.port,fp:this.s.fp}}
 info(){const t=this.target(),host=t.address.includes(':')?'['+t.address+']':t.address;let online=0,profiles=0;if(this.directory){online=this.directory.db.prepare('SELECT COUNT(*) n FROM profiles WHERE seen>?').get(Date.now()-75000).n;profiles=this.directory.db.prepare('SELECT COUNT(*) n FROM profiles').get().n}return{...this.settings,running:!!this.directory,error:this.error,publicConfigured:!!this.settings.address,channelPort:this.s.port,online,profiles,endpoint:host+':'+t.port,...(this.s.fp?{mainCode:mainCode(t),friendCode:directoryCode(t),updateInvite:'tongpin://join?'+new URLSearchParams({...t,code:'0000000000'}),manifestURL:'https://'+host+':'+t.port+'/updates/client'}:{})}}
 async open(settings){
  await this.s.identity();
  const directory=new FriendDirectory({dataDir:path.join(this.s.dataDir,'main-friends'),port:settings.port,
   host:this.s.listenHost,accountProfiles:true,verifyInPool:this.s.windowsServerIO});
  directory.tls={key:this.s.key,cert:this.s.cert};
  try{
   await directory.start({listen:false});
   const friends=directory.handle.bind(directory);
   const lease=await this.listeners.attach(settings.port,'main',{
    request:(req,res)=>void this.handle(directory,req,res,friends).catch(()=>res.destroy()),
   });
   directory.server=lease.server;
   directory.releaseListener=lease.close;
   return directory;
  }catch(error){await directory.close({closeServer:false});throw error;}
 }
 async handle(directory,req,res,friends){const pathname=(req.url||'').split('?')[0];if(pathname==='/v1'){const timer=setTimeout(()=>req.destroy(),15000);req.once('close',()=>clearTimeout(timer));return friends(req,res)}if(req.headers.origin){res.writeHead(403);res.end();return}if(req.method==='GET'&&(pathname==='/health'||pathname==='/main/info')){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(pathname==='/health'?{protocol:'tongpin-host-v2',serverHosted:true,mainService:true,mediaProtocol:3,identityProtocol:1,channelsRunning:!!this.s.hostServer}:{protocol:'tongpin-main-v1',friends:true,updates:true,channelsRunning:!!this.s.hostServer}));return}if((pathname==='/updates/plugins'||pathname.startsWith('/updates/plugins/'))&&this.s.pluginReleases)return this.s.pluginReleases.serve(req,res,pathname);if(pathname.startsWith('/updates/')){this.s.releases.serve(req,res);return}res.writeHead(404,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'此端口只提供好友与客户端更新，请使用频道自己的邀请码',code:'CHANNEL_PORT_REQUIRED'}))}
 async retire(directory){
  if(!directory)return;
  await directory.releaseListener();
  await directory.close({closeServer:false});
 }
 async start(){if(!this.settings.enabled||this.directory)return this.info();try{const settings=this.validate(this.settings);this.directory=await this.open(settings);this.settings=settings;this.error=''}catch(e){this.error=this.describeError(e,this.settings.port)}return this.info()}
 describeError(e,port){return e.code==='EADDRINUSE'?'主服务 TCP '+port+' 已被其他程序占用，请选择不同端口；频道服务未更改':e.code==='EACCES'?'主服务 TCP '+port+' 无法启用，请更换端口':e.message}
 async configure(data={},{listen=true}={}){if(this.changing)throw Error('主服务正在切换，请稍后');this.changing=true;let replacement;try{const next=this.validate({...this.settings,...data}),old=this.directory;if(listen&&next.enabled&&(!old||next.port!==this.settings.port))replacement=await this.open(next);const temporary=this.file+'.'+randomBytes(6).toString('hex')+'.tmp';writeFileSync(temporary,JSON.stringify(next));renameSync(temporary,this.file);this.settings=next;this.directory=next.enabled?(replacement||old):null;replacement=null;this.error='';if(old&&old!==this.directory)await this.retire(old);return this.info()}catch(e){if(replacement)await this.retire(replacement);throw Error(this.describeError(e,data.port||this.settings.port))}finally{this.changing=false}}
 async close(){const old=this.directory;this.directory=null;await this.retire(old)}
}
