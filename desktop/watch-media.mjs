import {assertWatchHost,missingWatchPageSource,unsupportedWatchSource} from '../lib/watch-policy.mjs';
import {WatchRangeCache} from './watch-range-cache.mjs';
import {WatchDiskCache} from './watch-disk-cache.mjs';
import {watchBurst} from './watch-burst.mjs';
import {watchRangeFetch} from './watch-range-fetch.mjs';
import {localWatchFile} from './watch-local.mjs';
import {pageVideoReferences} from './watch-page.mjs';
import {setTimeout as delay} from 'node:timers/promises';
// Public video discovery and an authenticated loopback-only media bridge.
// Page discovery starts with public declarations, then optionally checks the loaded video element. Redirects and
// media requests use robotFetch's DNS pinning and public-address checks.
import {randomBytes,createHash} from 'node:crypto';
import {Readable,PassThrough} from 'node:stream';import {pipeline} from 'node:stream/promises';
import {robotFetch,publicIP} from './robot-net.mjs';import net from 'node:net';
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const LIMIT=2*1024*1024;
export function videoURL(value,base){let u;try{u=new URL(String(value),base)}catch{throw fail('视频地址无效')}
 if(u.href.length>8000||u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||net.isIP(u.hostname)&&!publicIP(u.hostname)||/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(u.hostname))throw fail('一起看仅支持公开 HTTPS 视频地址');assertWatchHost(u.hostname);u.hash='';return u.href}
const kindOf=(r,first)=>{const type=String(r.headers['content-type']||'').split(';')[0].toLowerCase();if(first.toString('utf8',0,16).trimStart().startsWith('#EXTM3U')||/mpegurl/.test(type))return'hls';if(first.toString('ascii',4,8)==='ftyp'||first.toString('ascii',4,8)==='styp')return'mp4';if(first.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])))return'webm';return''};
async function bodyBounded(iterator,first,limit=LIMIT){const chunks=[first];let size=first.length;for(;;){if(size>limit)throw fail('视频页面或播放列表过大');const n=await iterator.next();if(n.done)break;size+=n.value.length;chunks.push(n.value)}return Buffer.concat(chunks)}
const watchFetch=(url,options)=>robotFetch(url,{...options,allowHost:assertWatchHost});
async function inspectVideo(address,fetcher,signal,readPage=false){
 const response=await fetcher(address,{signal,headers:{'Accept-Encoding':'identity'}});
 try{
  const final=videoURL(response.robotURL||address),iterator=response[Symbol.asyncIterator]();
  const first=(await iterator.next()).value||Buffer.alloc(0);
  const mime=String(response.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  if(mime==='text/html'||mime==='application/xhtml+xml'){
   if(!readPage)throw fail(unsupportedWatchSource);
   const html=(await bodyBounded(iterator,first,1024*1024)).toString('utf8');
   return{page:pageVideoReferences(html),url:final};
  }
  const kind=kindOf(response,first);
  if(!kind)throw fail(unsupportedWatchSource);
  if(kind==='hls')rewritePlaylist((await bodyBounded(iterator,first,1024*1024)).toString('utf8'),final,url=>url);
  return{url:final,kind,referer:final,source:address,title:''};
 }finally{response.destroy()}
}
export async function discoverVideo(value,{fetcher=watchFetch,signal,loadedPage}={}){
 const result=await inspectVideo(videoURL(value),fetcher,signal,true);
 if(!result.page)return result;

 let base=result.url;
 if(result.page.base){
  try{base=videoURL(result.page.base,base)}catch{throw fail(missingWatchPageSource)}
 }
 const checked=new Set([result.url]);
 const probe=async(references,referenceBase)=>{
  let attempts=0;
  for(const reference of references){
   let candidate;
   try{candidate=videoURL(reference,referenceBase)}catch{continue}
   if(checked.has(candidate))continue;
   if(attempts++>=4)break;
   checked.add(candidate);signal?.throwIfAborted();
   try{
    const media=await inspectVideo(candidate,fetcher,signal);
    return{...media,source:media.url};
   }catch{signal?.throwIfAborted()}
  }
 };
 const declared=await probe(result.page.references,base);
 if(declared)return declared;
 if(loadedPage){
  const references=await loadedPage(result.url,{fetcher,signal});
  signal?.throwIfAborted();
  const media=await probe(references,result.url);
  if(media)return media;
 }
 throw fail(missingWatchPageSource);
}
export function validatePlaylist(text){
 if(!text.trimStart().startsWith('#EXTM3U'))throw fail('播放列表无效');
 if(/#EXT-X-DEFINE/i.test(text))throw fail('不支持此播放列表格式');
 for(const line of text.split(/\r?\n/).filter(v=>/^#EXT-X-(?:SESSION-)?KEY:/i.test(v))){
  const method=line.match(/(?:[:,])METHOD=([^,]+)/i)?.[1],format=line.match(/(?:[:,])KEYFORMAT="([^"]+)"/i)?.[1];
  if(!['NONE','AES-128'].includes(method)||format&&format!=='identity'||method==='AES-128'&&!/URI="[^"]+"/.test(line))throw fail('此视频需要独立 DRM 授权，无法作为通用视频转发');
 }
 return text;
}
export function rewritePlaylist(text,base,register){validatePlaylist(text);return text.split(/\r?\n/).map(line=>{if(!line.trim())return line;if(line.trimStart().startsWith('#'))return line.replace(/\bURI="([^"]+)"/gi,(_,url)=>'URI="'+register(videoURL(url,base))+'"');return register(videoURL(line.trim(),base))}).join('\n')}
export class WatchMedia{
 constructor(getUser,{fetcher=watchFetch,diskCacheDir,loadedPage}={}){this.cache=new WatchRangeCache();this.diskCacheDir=diskCacheDir;this.getUser=getUser;this.fetcher=fetcher;this.loadedPage=loadedPage;this.sessions=new Map();this.requests=new Set();this.resolving=false;this.lastResolve=0}
 async progress({requestID}={}){const user=await this.getUser(),active=this.activeResolve;return active&&user&&requestID&&active.requestID===requestID&&active.user===user.id?{route:active.route||''}:{}}
 async resolveFile({localPath,requestID},getFFmpeg){
  const user=await this.getUser();if(!user)throw fail('请先登录',401);
  if(this.resolving||this.sessions.size>=8)throw fail('视频正在加载，请结束旧的一起看后重试',429);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
  this.resolving=true;this.requests.add(controller);this.activeResolve={user:user.id,requestID,controller};
  let file;
  try{
   file=await localWatchFile(localPath,getFFmpeg,controller.signal);controller.signal.throwIfAborted();
   const ticket=randomBytes(24).toString('hex'),source='https://watch-relay.invalid/local/'+file.root,local='/watch-media/'+ticket+'/'+file.root;
   const session={user:user.id,used:Date.now(),localFile:file,local,source,kind:file.kind,controllers:new Set(),result:{title:file.title},onClose:()=>file.close()};
   this.sessions.set(ticket,session);const lease=this.retain(ticket);session.initialLease=lease;
   file.warm();return{ticket,lease,local,source,kind:file.kind,title:file.title};
  }catch(error){file?.close();if(controller.signal.aborted)throw fail('本地视频解析已取消或超时');throw error}
  finally{clearTimeout(timer);this.requests.delete(controller);this.activeResolve=null;this.resolving=false}
 }
 async resolve({url,requestID,shared,relay}={}){
  const user=await this.getUser();if(!user)throw fail('请先登录',401);if(this.resolving)throw fail('正在解析视频，请稍候',429);
  if(this.diskCacheDir&&!this.disk)this.disk=new WatchDiskCache(this.diskCacheDir);
  this.resolving=true;this.lastResolve=Date.now();const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),40000);
  this.requests.add(controller);this.activeResolve={requestID,user:user.id,controller};
  try{
   const fetcher=relay?.fetcher||this.fetcher;
   const result=shared||await discoverVideo(url,{fetcher,signal:controller.signal,loadedPage:this.loadedPage});
   videoURL(result.url);
   for(const[k,s]of this.sessions)if(!s.shared&&Date.now()-s.used>21600000)this.drop(k);
   if(this.sessions.size>=8){const old=[...this.sessions].find(([,s])=>!s.shared)?.[0];if(old)this.drop(old);else throw fail('Active video session limit reached',429);}
   const ticket=randomBytes(24).toString('hex'),session={user:user.id,used:Date.now(),assets:new Map(),fetcher,referer:result.referer,kind:result.kind,controllers:new Set(),result,onClose:relay?.close};
   this.sessions.set(ticket,session);let local;
   local=this.register(ticket,session,result.url);
   if(controller.signal.aborted){this.drop(ticket);controller.signal.throwIfAborted()}
   session.local=local;session.source=result.source||videoURL(url);
   if(controller.signal.aborted){this.drop(ticket);controller.signal.throwIfAborted()}
   const lease=this.retain(ticket);session.initialLease=lease;
   return{kind:session.kind,source:result.source||videoURL(url),title:result.title,catalog:result.catalog,catalogWarning:result.catalogWarning,ticket,lease,local};
  }catch(e){if(controller.signal.aborted)throw fail('视频解析超时，请重新连接浏览器线路后重试');throw e}
  finally{clearTimeout(timer);this.requests.delete(controller);this.resolving=false;this.activeResolve=null}
 }
 drop(ticket){this.cache.drop(ticket);const s=this.sessions.get(ticket);if(s){for(const c of s.controllers)c.abort();s.onClose?.();this.sessions.delete(ticket)}void this.disk?.drop(ticket).catch(()=>{})}
 register(ticket,session,url){url=videoURL(url);const id=createHash('sha256').update(url).digest('hex').slice(0,32);if(session.assets.size>=4096&&!session.assets.has(id)){const old=session.assets.keys().next().value;session.assets.delete(old)}session.assets.set(id,url);return'/watch-media/'+ticket+'/'+id}
 // Parsing and viewing own distinct leases. A slow publish response can finish
 // after the player has already reused this source; releasing that parser must
 // never discard the player's live cache (or a newer retry's cache).
 retain(ticket){const s=this.sessions.get(ticket);if(!s)throw fail('视频会话已过期',410);s.leases||=new Set();if(s.leases.size>=32)throw fail('视频仍有未结束的读取，请关闭旧播放器后重试',429);const lease=randomBytes(16).toString('hex');s.leases.add(lease);s.used=Date.now();s.released=false;return lease}
 async release({ticket,lease,requestID}={}){const s=this.sessions.get(ticket),user=await this.getUser();if(requestID&&this.activeResolve?.requestID===requestID&&this.activeResolve?.user===user?.id)this.activeResolve.controller.abort();if(s&&s.user===user?.id){if(!s.leases?.delete(lease||s.initialLease)||s.leases.size)return{ok:true};if(s.shared){s.released=true;s.prefetch?.abort();this.cache.drop(ticket);await this.disk?.discard(ticket);return{ok:true}}this.drop(ticket)}return{ok:true}}
 async open(ticket,asset,range,{prefetch=false,rate,preview=false,loadMode='normal'}={}){
  const stream=new PassThrough({highWaterMark:65536});stream.headers={};stream.statusCode=200;
  const ready=new Promise((resolve,reject)=>{stream.writeHead=(status,headers)=>{stream.statusCode=status;stream.headers=Object.fromEntries(Object.entries(headers).map(([k,v])=>[k.toLowerCase(),v]));stream.headersSent=true;resolve(stream)};stream.once('error',reject)});
  void this.serve({method:'GET',url:'/watch-media/'+ticket+'/'+asset,headers:{range,'x-tongpin-load-mode':loadMode,...(prefetch?{'x-tongpin-prefetch':'1','x-tongpin-preload-bps':String(rate||262144)}:{}),...(preview?{'x-tongpin-preview':'1'}:{})}},stream,{relayed:true}).catch(e=>stream.destroy(e));
  return ready;
 }
 async playlistText(ticket,s,id,value){
  if(typeof value==='string')return value;
  if(!value.promise){
   if(this.requests.size>=10)throw fail('视频正在加载，请稍候',429);
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);this.requests.add(controller);s.controllers.add(controller);
   value.promise=Promise.resolve().then(()=>value.load(controller.signal)).then(text=>{
    controller.signal.throwIfAborted();if(this.sessions.get(ticket)!==s)throw fail('一起看已结束或已切换',410);
    if(typeof text!=='string'||Buffer.byteLength(text)>1048576)throw fail('播放列表过大');s.playlists.set(id,text);return text;
   }).catch(e=>{value.promise=null;throw e}).finally(()=>{clearTimeout(timer);this.requests.delete(controller);s.controllers.delete(controller)});
  }
  return value.promise;
 }
 async serve(req,res,{relayed=false}={}){
  const m=/^\/watch-media\/([a-f0-9]{48})\/([a-f0-9]{32})$/.exec(req.url||''),s=m&&this.sessions.get(m[1]),user=await this.getUser();
  if(req.method!=='GET'||!s||s.user!==user?.id||Date.now()-s.used>21600000)throw fail('视频会话已过期，请重新打开一起看',403);
  const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox; frame-ancestors 'none'",'Cross-Origin-Resource-Policy':'same-origin'};
  s.used=Date.now();
  if(s.localFile){
   if(req.headers['x-tongpin-cache-info']==='1'){res.writeHead(200,{...security,'Content-Type':'application/json'});res.end('{}');return}
   if(!relayed&&req.headers['x-tongpin-prefetch']==='1'&&req.headers['x-tongpin-load-mode']==='voice'){res.writeHead(204,security);res.end();return}
   return s.localFile.serve(m[1],m[2],req,res,security);
  }
  const manifest=s.playlists?.get(m[2]),url=s.assets.get(m[2]);if(!manifest&&!url)throw fail('视频资源不存在',404);
  const protectVoice=()=>{
   s.voiceUntil=Date.now()+8000;
   s.prefetch?.abort();
   s.relayPrefetch?.forEach(controller=>controller.abort());
  };
  if(req.headers['x-tongpin-cache-info']==='1'){
   if(req.headers['x-tongpin-load-mode']==='voice')protectVoice();
   if(req.headers['x-tongpin-cache-reset']==='1'){s.prefetch?.abort();await this.disk?.reset(m[1])}
   await this.disk?.ready;res.writeHead(200,{...security,'Content-Type':'application/json'});res.end(JSON.stringify({...this.disk?.info(),networkBps:s.networkBps||0,voiceLimited:Date.now()<(s.voiceUntil||0)}));return;
  }
  const prefetch=req.headers['x-tongpin-prefetch']==='1',preview=req.headers['x-tongpin-preview']==='1';
  // A viewer has its own cache and rate budget. Reuse publisher cache hits,
  // but stream relay misses without reserving a second cache entry or pacing twice.
  const relayPrefetch=prefetch&&relayed&&s.shared;
  const loadMode=['burst','voice'].includes(req.headers['x-tongpin-load-mode'])?req.headers['x-tongpin-load-mode']:'normal';
  if(loadMode==='voice'&&!relayed)protectVoice();
  if(manifest){const text=await this.playlistText(m[1],s,m[2],manifest);if(res.destroyed)return;res.writeHead(200,{...security,'Content-Type':'application/vnd.apple.mpegurl'});res.end(text);return}
  const range=req.headers.range;if(range&&!/^bytes=\d*-\d*$/.test(range))throw fail('视频范围请求无效');
  const rangeKey=m[1]+':'+m[2]+':'+String(range||''),cached=s.shared&&this.cache.get(rangeKey);
  if(cached){if(!prefetch&&!preview)this.disk?.consume(rangeKey);res.writeHead(206,{...cached.headers,'X-Tongpin-Cache':'memory'});res.end(cached.body);return}
  const disk=await this.disk?.get(rangeKey,{consume:!prefetch&&!preview});
  if(disk){if(res.destroyed){disk.stream.destroy();return}res.writeHead(disk.status,{...disk.headers,'X-Tongpin-Cache':'disk'});await pipeline(disk.stream,res);return}
  if(!prefetch&&!preview&&s.prefetchKey===rangeKey)s.prefetch?.abort();
  if(prefetch&&(this.requests.size>=6||Date.now()<(s.voiceUntil||0)||
    (relayPrefetch?(s.relayPrefetch?.size||0)>=2:(!this.disk||s.released||s.prefetch))))throw fail('预缓存正在让出带宽',429);
  if(this.requests.size>=10)throw fail('视频正在加载，请稍候',429);
  const controller=new AbortController();this.requests.add(controller);s.controllers.add(controller);
  if(relayPrefetch)(s.relayPrefetch??=new Set()).add(controller);
  else if(prefetch){s.prefetch=controller;s.prefetchKey=rangeKey}
  const abort=()=>{if(!res.writableFinished)controller.abort()};res.once('close',abort);let remote,writer,burstSlot=false;
  try{
   const options={signal:controller.signal,background:prefetch,preview,mediaRange:/^bytes=\d+-\d+$/.test(range||''),loadMode:Date.now()<(s.voiceUntil||0)?'voice':loadMode,preloadBps:Number(req.headers['x-tongpin-preload-bps'])||262144,headers:{'Accept-Encoding':'identity',Referer:videoURL(s.referer),...(range?{Range:range}:{})}};
   const rangeFetcher=(address,request)=>watchRangeFetch(s.fetcher,address,request,{idleMs:prefetch?6000:2500,headersMs:prefetch?8000:5000});
   if(!prefetch&&!preview&&loadMode==='burst'&&!s.noBurst&&new URL(url).hostname!=='watch-relay.invalid'&&(this.burstSlots||0)<2&&Date.now()>=(s.voiceUntil||0)){
    this.burstSlots=(this.burstSlots||0)+1;burstSlot=true;
    remote=await watchBurst(rangeFetcher,url,options,{allowed:()=>Date.now()>=(s.voiceUntil||0),disabled:()=>{s.noBurst=true}});
   }else remote=await rangeFetcher(url,options);
   const began=performance.now(),it=remote[Symbol.asyncIterator](),first=(await it.next()).value||Buffer.alloc(0),kind=kindOf(remote,first),headers={...security};
   if(kind==='hls'){const text=(await bodyBounded(it,first,1024*1024)).toString('utf8'),body=rewritePlaylist(text,remote.robotURL||url,u=>this.register(m[1],s,u));res.writeHead(200,{...headers,'Content-Type':'application/vnd.apple.mpegurl'});res.end(body);return}
   if(/text|html|json|xml/.test(String(remote.headers['content-type']||'')))throw fail('视频来源暂时不可播放');
   for(const key of ['content-length','content-range','accept-ranges'])if(remote.headers[key])headers[key]=remote.headers[key];
   headers['Content-Type']=kind==='mp4'?'video/mp4':kind==='webm'?'video/webm':'application/octet-stream';
   const cache=this.cache,length=Number(headers['content-length']),status=remote.statusCode||200,canCache=s.shared&&!relayPrefetch&&range&&status===206&&Number.isSafeInteger(length)&&length>0&&length<=cache.entryLimit;
   // Only complete, bounded responses are admitted. Truncated/aborted downloads
   // cannot become a cache hit. Open-ended movie requests remain native streams.
   if(!preview&&!relayPrefetch&&!s.released&&(status===206||status===200)&&length>0&&Number.isSafeInteger(length))writer=await this.disk?.begin(rangeKey,m[1],length,headers,status,{prefetch});
   if(prefetch&&!writer&&!relayPrefetch)throw fail('预缓存空间已满，等待播放释放空间',507);
   if(res.destroyed)controller.abort();controller.signal.throwIfAborted();res.writeHead(status,{...headers,'X-Tongpin-Cache':writer?'writing':'bypass'});
   const ceiling=64*1024*1024;
   const rate=prefetch&&!relayPrefetch?Math.max(32768,Math.min(ceiling,Number(req.headers['x-tongpin-preload-bps'])||262144)):0;
   const opportunistic=!!rate&&req.headers['x-tongpin-preload-opportunistic']==='1';
   let size=0,parts=canCache?[]:null,voicePaced=false,usedSharedBudget=false;
   const collect=async chunk=>{size+=chunk.length;if(parts){if(size<=cache.entryLimit)parts.push(chunk);else parts=null}if(writer)try{await writer.write(chunk)}catch{await writer.abort();writer=null;if(prefetch)throw fail('预缓存暂时不可用',507)}};
   // Hold one bounded block until EOF/cache commit. Content-Length lets a
   // browser finish before response.end(); delivering the last byte earlier
   // would let the next playback request cancel a not-yet-committed prefetch.
   await pipeline(Readable.from((async function*(){let chunk=first,tail=null,delivered=0;
    let pacedAt=performance.now(),pacedBytes=0;
    const pace=async bytes=>{
     const voice=loadMode==='voice'||Date.now()<(s.voiceUntil||0);
     // Recheck on each block. With playback safely ahead and no competing
     // reads, the live source can speed up without waiting for a new segment.
     const hasSpareSlot=opportunistic&&s.controllers.size===1;
     if(voice)voicePaced=true;
     if(opportunistic&&!hasSpareSlot)usedSharedBudget=true;
     const currentRate=voice?Math.max(65536,Math.min(2*1024*1024,(s.networkBps||524288)*.45)/Math.max(1,s.controllers.size)):hasSpareSlot?ceiling:rate;
     if(currentRate){
      const wait=(bytes-pacedBytes)/currentRate*1000-(performance.now()-pacedAt);
      if(wait>0)await delay(Math.min(wait,1500),undefined,{signal:controller.signal});
     }
     pacedAt=performance.now();pacedBytes=bytes;
    };
    for(;;){for(let at=0;at<chunk.length;at+=65536){const piece=chunk.subarray(at,at+65536);await collect(piece);if(tail){yield tail;delivered+=tail.length;await pace(delivered)}tail=piece}const n=await it.next();if(n.done)break;chunk=n.value}
    if(writer){if(s.released)await writer.abort();else await writer.finish();writer=null}if(tail){await pace(delivered+tail.length);yield tail}
   })()),res,{signal:controller.signal});
   if(this.sessions.get(m[1])===s){
    await writer?.finish();writer=null;
    if(parts&&size===length&&s.shared&&!s.released)cache.put(rangeKey,Buffer.concat(parts),headers);
    const elapsed=performance.now()-began;
    const measured=(!prefetch||opportunistic&&!usedSharedBudget)&&!preview&&!voicePaced&&!remote.headers['x-tongpin-cache'];
    if(measured&&size>=131072&&elapsed>=2){
     const speed=size/Math.max(8,elapsed)*1000;
     s.networkBps=s.networkBps?s.networkBps*.65+speed*.35:speed;
    }
   }
  }finally{
   await writer?.abort();remote?.destroy();if(burstSlot)this.burstSlots--;res.off('close',abort);
   this.requests.delete(controller);s.controllers.delete(controller);s.relayPrefetch?.delete(controller);
   if(s.prefetch===controller){s.prefetch=null;s.prefetchKey=null}
  }
 }
 async close(){this.cache.clear();for(const c of this.requests)c.abort();this.requests.clear();for(const s of this.sessions.values())s.onClose?.();this.sessions.clear();const disk=this.disk;this.disk=null;await disk?.close()}
}
