import {randomBytes} from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {noLinks} from './storage-location.mjs';

const fail=(message,status=403)=>Object.assign(Error(message),{status});

// Only registered, release-owned component pages use this transport. Ordinary
// plugin pages retain their opaque-origin sandbox and cannot opt into it.
export class ServiceConsoles {
 constructor(robots){this.r=robots;this.s=robots.s;this.windows=new Map();this.closed=false}
 async listener(){
  if(this.closed)throw fail('控制台已关闭',410);
  if(this.ready)return this.ready;
  this.ready=(async()=>{
   const settings=noLinks(this.s.dataDir,path.join(this.s.dataDir,'console-port.json'));
   let preferred=0;try{const {port}=JSON.parse(await fs.readFile(settings,'utf8'));if(Number.isInteger(port)&&port>=20000&&port<=65535)preferred=port}catch{}
   const server=http.createServer((req,res)=>{void (async()=>{
    try{
     if(req.headers.host!==new URL(this.origin).host||req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==this.origin)throw fail('控制台来源无效');
     await this.request(req,res,new URL(req.url,this.origin),this.origin,this.s.gatewayOrigin);
    }catch(error){if(res.headersSent){res.destroy();return}res.writeHead(error.status||500,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({error:String(error.message).slice(0,400)}))}
   })()});
   server.requestTimeout=30000;server.headersTimeout=10000;
   const listen=port=>new Promise((resolve,reject)=>{const bad=e=>{server.off('listening',ok);reject(e)},ok=()=>{server.off('error',bad);resolve()};server.once('error',bad);server.once('listening',ok);server.listen(port,'127.0.0.1')});
   try{await listen(preferred)}catch(error){if(!preferred||error.code!=='EADDRINUSE')throw error;await listen(0)}
   this.server=server;this.origin='http://127.0.0.1:'+server.address().port;
   try{await fs.writeFile(settings,JSON.stringify({port:server.address().port}))}catch{}
   if(this.closed){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));throw fail('控制台已关闭',410)}
   return this.origin;
  })().catch(error=>{this.ready=null;throw error});
  return this.ready;
 }
 async open(target,value,{remotePanel=false}={}){
  const initialPath=value.initialPath;
  if(typeof initialPath!=='string'||initialPath.length>4096||!/^\/(?!\/)[a-z0-9_./-]*$/i.test(initialPath)||
   initialPath.startsWith('/api/')||initialPath.split('/').some(part=>part==='.'||part==='..'))throw fail('控制台资源路径无效',400);
  const user=await this.r.user(),fp=this.s.target?.fp||'local',key=fp+':'+(value.instance?.peer||target.room)+':'+target.id;
  for(const [ticket,item] of this.windows)if(item.key===key)this.remove(ticket);
  if(this.windows.size>=3)throw fail('最多同时打开三个控制台',429);
  const remote=remotePanel||!!this.s.platformRuntime?.remotePanels;
  const origin=remote?'':await this.listener();
  const ticket=randomBytes(32).toString('hex'),base='/service-console/'+ticket+'/',secret=randomBytes(32).toString('hex');
  const item={key,ticket,base,remote,secret,secretUntil:Date.now()+60000,cookie:randomBytes(32).toString('hex'),user:user.id,fp,target:{room:target.room,id:target.id,instance:value.instance,...(target.scope?{scope:target.scope}:{})},initialPath,title:value.title||'私密控制台',last:Date.now()};
  this.windows.set(ticket,item);
  item.timer=setInterval(()=>{if(Date.now()-item.last>120000)this.remove(ticket)},30000);item.timer.unref();
  // A separate loopback origin keeps the embedded component away from Tongpin's
  // parent DOM and host APIs. Linux uses its authenticated management proxy.
  return {embeddedConsole:{url:origin+base+'#'+secret,ticket,title:item.title}};
 }
 remove(ticket){const item=this.windows.get(ticket);if(item){clearInterval(item.timer);this.windows.delete(ticket)}}
 async release(target){const item=this.windows.get(target.ticket);if(item&&item.user===(await this.r.user()).id&&item.target.room===target.room&&item.target.id===target.id)this.remove(target.ticket);return{closed:true}}
 async request(req,res,url,origin=this.s.gatewayOrigin,frameOrigin="'self'",{remotePanel=false}={}){
  const remote=remotePanel||!!this.s.platformRuntime?.remotePanels;
  if(!remote&&origin!==this.origin)throw fail('控制台地址无效',404);
  const match=url.pathname.match(/^\/service-console\/([a-f0-9]{64})\/(.*)$/);if(!match)throw fail('控制台地址无效',404);
  const item=this.windows.get(match[1]);
  if(!item||item.remote!==remote||item.fp!==(this.s.target?.fp||'local')||(await this.r.user()).id!==item.user)throw fail('控制台入口已失效，请重新打开',401);
  item.last=Date.now();
  const nonce=randomBytes(18).toString('base64'),sessionCookie='tp_console='+item.cookie+'; HttpOnly; SameSite=Strict; Path='+item.base+'; Max-Age=7200'+(remotePanel?'; Secure':'');
  const reply=(status,type,body,extra={})=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Set-Cookie':sessionCookie,...extra});res.end(body)};
  const render=(value,pathname='')=>{
   let bytes=Buffer.from(value.body||'','base64');
   if(/text\/html/.test(value.contentType)){
    const navigation=pathname?'history.replaceState(null,"",'+JSON.stringify(pathname)+');':'';
    let html=bytes.toString();
    html=html.replace(/(src|href)="\/(?!\/)/g,'$1="'+item.base).replace(/(src|href)="\.\//g,'$1="'+item.base).replace(/<script(?![^>]*\bnonce=)/gi,'<script nonce="'+nonce+'"');
    html=html.replace(/<head(?:\s[^>]*)?>/i,head=>head+'<script nonce="'+nonce+'">'+navigation+'window.__TONGPIN_BASE__='+JSON.stringify(item.base)+';window.__TONGPIN_EMBEDDED__=true;</script>');
    bytes=Buffer.from(html);
   }
   reply(value.status,value.contentType,bytes,{'Content-Security-Policy':"default-src 'self'; script-src 'self' 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; media-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors "+frameOrigin});
  };
  if(match[2]==='_bootstrap'){
   if(req.method!=='POST'||req.headers.origin!==origin)throw fail('控制台来源无效');
   const contentType=String(req.headers['content-type']||'').split(';')[0];
   const navigation=!remote&&contentType==='application/x-www-form-urlencoded'&&req.headers['sec-fetch-mode']==='navigate';
   if(!navigation&&contentType!=='application/json')throw fail('控制台请求无效',400);
   const body=(await this.s.body(req,1024)).toString();
   const token=navigation?new URLSearchParams(body).get('token'):JSON.parse(body)?.token;
   if(!item.secret||Date.now()>item.secretUntil||token!==item.secret)throw fail('控制台入口已使用或已过期',401);
   // Consume before awaiting host authorization; concurrent replays cannot both
   // exchange the same entry for a session.
   item.secret=null;
   let value;
   try{
    // The broker checks current membership and the installed signature before
    // serving even a static asset. Opening doesn't require reading the queue.
    value=await this.r.panel({...item.target,action:'console-http',payload:{path:item.initialPath,method:navigation?'GET':'HEAD'}},{remotePanel});
    if(value.status!==200||!/^text\/html\b/i.test(value.contentType))throw fail('控制台页面不可用',502);
    const user=await this.r.user();
    if(this.windows.get(item.ticket)!==item||item.fp!==(this.s.target?.fp||'local')||user.id!==item.user)throw fail('控制台入口已失效',401);
    item.authenticated=true;
   }catch(error){if(this.windows.get(item.ticket)===item)this.remove(item.ticket);throw error}
   const pathname=item.base+item.initialPath.slice(1);
   if(navigation)render(value,pathname);
   else reply(200,'application/json',JSON.stringify({path:pathname}));
   return;
  }
  const cookie=String(req.headers.cookie||'').split(';').map(v=>v.trim()).includes('tp_console='+item.cookie);
  if(!cookie||!item.authenticated){
   if(match[2]||req.method!=='GET')throw fail('请从声栖重新打开控制台',401);
   const exchange=remote
    ?`fetch('./_bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})}).then(async r=>{const v=await r.json();if(!r.ok)throw Error(v.error||'入口已失效');location.replace(v.path)}).catch(e=>document.querySelector('p').textContent=e.message);`
    :`const form=document.forms[0];form.elements.namedItem('token').value=token;form.submit();`;
   const form=remote?'':'<form method="post" action="./_bootstrap" hidden><input name="token"></form>';
   reply(200,'text/html; charset=utf-8',`<!doctype html><meta charset="utf-8"><title>私密控制台</title><style>body{background:#171f18;color:#c4dcb2;font:16px system-ui;padding:32px}</style><p>正在打开私密控制台…</p>${form}<script nonce="${nonce}">const token=location.hash.slice(1);history.replaceState(null,'',location.pathname);if(/^[a-f0-9]{64}$/.test(token)){${exchange}}else document.querySelector('p').textContent='请从声栖重新打开控制台';</script>`,{'Set-Cookie':'','Referrer-Policy':remote?'no-referrer':'same-origin','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors "+frameOrigin});return;
  }
  if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers.origin!==origin)throw fail('控制台来源无效');
  const action=match[2]==='_events'?'console-events':'console-http',body=['GET','HEAD'].includes(req.method)?undefined:(await this.s.body(req,1048576)).toString('base64');
  const value=await this.r.panel({...item.target,action,payload:{path:'/'+match[2]+url.search,method:req.method,body,contentType:req.headers['content-type'],fileName:req.headers['x-filename']}},{remotePanel});
  if(action==='console-events'){reply(200,'application/json',JSON.stringify(value));return}
  render(value);
 }
 async close(){this.closed=true;for(const ticket of this.windows.keys())this.remove(ticket);await this.ready?.catch(()=>{});if(this.server?.listening){this.server.closeAllConnections();await new Promise(resolve=>this.server.close(resolve))}}
}
