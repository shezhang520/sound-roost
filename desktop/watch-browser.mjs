import {createServer} from 'node:http';
import {once} from 'node:events';
import {watchAddress,assertWatchHost} from '../lib/watch-policy.mjs';

const responses={
 document:/^(text\/html|application\/xhtml\+xml)$/,
 script:/^(text|application)\/(?:java|ecma)script$/,
 stylesheet:/^text\/css$/,
 xhr:/^(application\/(?:[a-z0-9.+-]+\+)?json|text\/plain)$/,
 fetch:/^(application\/(?:[a-z0-9.+-]+\+)?json|text\/plain)$/,
};
const headersToKeep=new Set(['content-type','content-security-policy','content-security-policy-report-only',
 'x-frame-options','x-content-type-options','cross-origin-resource-policy','access-control-allow-origin']);

async function readText(response,limit){
 const chunks=[];
 let size=0;
 for await(const chunk of response){
  size+=chunk.length;
  if(size>limit)throw Error('Page resource exceeds its size limit');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks);
}

async function launch(chromium,proxy){
 const options={headless:true,chromiumSandbox:true,timeout:3500,proxy:{server:proxy,bypass:'<-loopback>'},
  args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp']};
 if(process.platform!=='win32')return chromium.launch(options);
 try{return await chromium.launch({...options,channel:'msedge'})}catch{return chromium.launch({...options,channel:'chrome'})}
}

// The page has no direct network path. Fulfill bounded public text responses with the same
// HTTPS/address policy as media discovery, with no credentials or redirect origin changes.
export async function discoverLoadedVideo(address,{fetcher,signal}){
 const origin=watchAddress(address,{allowLocalMarker:false}).origin;
 const deadline=AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(10500)]);
 const deny=createServer((_request,response)=>{response.writeHead(403);response.end()});
 deny.on('connect',(_request,socket)=>socket.destroy());
 deny.on('upgrade',(_request,socket)=>socket.destroy());
 let browser;
 const close=()=>{void browser?.close().catch(()=>{})};
 deadline.addEventListener('abort',close,{once:true});
 try{
  const {chromium}=await import('playwright-core');
  deadline.throwIfAborted();
  deny.listen(0,'127.0.0.1');await once(deny,'listening');
  browser=await launch(chromium,`http://127.0.0.1:${deny.address().port}`);
  deadline.throwIfAborted();
  const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
  await context.routeWebSocket('**/*',socket=>socket.close());
  let requests=0,bytes=0;
  await context.route('**/*',async route=>{
   const request=route.request(),type=request.resourceType(),accepted=responses[type];
   if(request.method()!=='GET'||!accepted||requests>=32||bytes>=3*1024*1024)return route.abort().catch(()=>{});
   let response;
   try{
    const url=watchAddress(request.url(),{allowLocalMarker:false});
    if(type==='document'&&url.origin!==origin)throw Error('Cross-origin frame');
    requests++;
    response=await fetcher(url.href,{headers:{'Accept-Encoding':'identity'},signal:deadline,redirects:0});
    if((response.robotURL&&response.robotURL!==url.href)||!accepted.test(String(response.headers['content-type']||'').split(';')[0].trim().toLowerCase()))throw Error('Unsupported page resource');
    const body=await readText(response,type==='document'?1024*1024:512*1024);
    bytes+=body.length;if(bytes>3*1024*1024)throw Error('Page resources exceed their shared size limit');
    const headers=Object.fromEntries(Object.entries(response.headers).filter(([name,value])=>headersToKeep.has(name)&&typeof value==='string'));
    await route.fulfill({status:200,headers,body});
   }catch{await route.abort().catch(()=>{})}
   finally{response?.destroy()}
  });
  const page=await context.newPage();
  page.on('popup',popup=>void popup.close().catch(()=>{}));
  page.on('dialog',dialog=>void dialog.dismiss().catch(()=>{}));
  await page.goto(address,{waitUntil:'domcontentloaded',timeout:4500});
  const found=await page.waitForFunction(()=>{
   const documents=[document],sources=[];
   for(let index=0;index<documents.length&&index<8&&sources.length<8;index++){
    const doc=documents[index];
    for(const frame of doc.querySelectorAll('iframe')){
     if(documents.length>=8)break;
     if(frame.contentDocument)documents.push(frame.contentDocument);
    }
    for(const video of doc.querySelectorAll('video')){
     if(video.mediaKeys||video.srcObject)continue;
     const candidates=[video.currentSrc,video.getAttribute('src'),...Array.from(video.querySelectorAll('source'),source=>source.getAttribute('src'))];
     for(const candidate of candidates){
      if(!candidate||candidate.length>8000)continue;
      try{const url=new URL(candidate,doc.baseURI);if(url.protocol==='https:'&&sources.length<8&&!sources.includes(url.href))sources.push(url.href)}catch{}
     }
     if(sources.length>=8)break;
    }
   }
   return sources.length?sources:false;
  },undefined,{polling:150,timeout:5500});
  const references=await found.jsonValue();
  return references.filter(value=>{try{return assertWatchHost(new URL(value).hostname)}catch{return false}});
 }catch{return []}
 finally{
  deadline.removeEventListener('abort',close);
  await browser?.close().catch(()=>{});
  if(deny.listening){deny.closeAllConnections();await new Promise(resolve=>deny.close(resolve))}
 }
}
