import {bufferAhead} from './watch-sync.mjs';
const MiB=1024*1024;
const minRate=32768;
const minReserve=2;
export function watchCacheBudget({speed=0,bitrate=0,ahead=0,paused=false,busy=false,saveData=false,congested=false}){
 if(congested)return{rate:0,mode:'congested',buffer:24,opportunistic:false};
 if(busy||saveData||ahead<minReserve)return{rate:0,mode:'yield',buffer:24,opportunistic:false};
 // Budget from measured media throughput, current video bitrate and reserve.
 // Once playback has a reserve, probe slowly instead of getting stuck on
 // an old, low foreground estimate. A paused player needs less headroom.
 const reserve=paused?0:Math.max(bitrate,65536);
 const spare=speed>0?speed-reserve-Math.max(65536,speed*.12):524288;
 const rate=Math.min(64*MiB,Math.max(minRate,spare*(ahead<8?.35:.82)));
 // Keep a decoded reserve; the much larger lead belongs in the disk cache.
 return{rate:Math.round(rate),mode:'ahead',buffer:24,opportunistic:ahead>=16};
}
export function localWatchAsset(value,origin){try{const u=new URL(value,origin);return u.origin===origin&&/^\/watch-media\/[a-f0-9]{48}\/[a-f0-9]{32}$/.test(u.pathname)&&!u.search?u.href:null}catch{return null}}
export function fragmentRequest(f,origin){
 const url=localWatchAsset(f?.url,origin);if(!url)return null;
 const start=f.byteRangeStartOffset,end=f.byteRangeEndOffset,range=Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&end>start?`bytes=${start}-${end-1}`:'';
 return{url,range,key:url+':'+range};
}
// One speculative transfer, private disk-backed segments, never a second
// playback clock. Yield to voice pressure or an actual playback underrun.
/** @param {any} hls @param {HTMLVideoElement} video @param {any} options */
export function watchPreload(hls,video,{local,origin=location.origin,fetcher=fetch,getLatency=()=>null,policy=null,isBusy=()=>false,onState=()=>{}}){
 const infoURL=localWatchAsset(local,origin),done=new Map(),foregroundKeys=new Map();let closed=false,active=null,activeKey=null,timer,info={enabled:false,networkBps:0},infoAt=0,quiet=0,checking=false,generation=0,priorityAt=0,lastState={networkBps:0};
 // Voice pressure comes from the shared policy, never a second RTT gate.
 const key=f=>fragmentRequest(f,origin)?.key;
 const settled=(_e,data)=>{const f=data?.frag;if(f&&foregroundKeys.get(f.type)===key(f))foregroundKeys.delete(f.type)};
 const loaded=(event,data)=>{settled(event,data);const f=data?.frag,k=key(f);if(k)done.set(k,{end:(f.start||0)+(f.duration||0),type:f.type});if(f?.initSegment){const k=key(f.initSegment);if(k)done.set(k,{end:Infinity,type:'init'})}};
 const interrupt=()=>{quiet=Math.max(quiet,Date.now()+350);if(activeKey)active?.abort()};
 const foreground=(_event,data)=>{
  const f=data?.frag,k=key(f);
  if(k)foregroundKeys.set(f.type,k);
  if(activeKey&&(activeKey===k||bufferAhead(video)<minReserve))interrupt();
 };
 const wait=()=>{if(bufferAhead(video)<minReserve)interrupt()};
 // A seek changes scheduling, not cache validity. Already-downloaded target
 // fragments must survive; deleting them here made cached jumps download again.
 const focus=()=>{generation++;foregroundKeys.clear();active?.abort();quiet=Date.now()+150;onState({end:video.currentTime,mode:'seek'})};
 async function reset(){generation++;active?.abort();done.clear();quiet=Date.now()+1200;if(!infoURL||closed)return;try{await fetcher(infoURL,{headers:{'X-Tongpin-Cache-Info':'1','X-Tongpin-Cache-Reset':'1'},credentials:'same-origin'})}catch{}}
 const tracks=()=>{const index=hls.loadLevel>=0?hls.loadLevel:hls.currentLevel>=0?hls.currentLevel:0;const main=hls.levels[index]?.details,audio=hls.audioTracks[hls.audioTrack]?.details;return{index,lists:[main,audio].filter(d=>d&&!d.live&&Array.isArray(d.fragments))}};
 async function tick(){
  if(closed||checking)return;checking=true;let next=500;
  try{
   if(!infoURL)return;
   const now=Date.now();
   if(now-infoAt>3000){infoAt=now;const ac=new AbortController();active=ac;const timeout=setTimeout(()=>ac.abort(),2000);try{const r=await fetcher(infoURL,{headers:{'X-Tongpin-Cache-Info':'1','X-Tongpin-Load-Mode':policy?.mode(bufferAhead(video))||'normal'},signal:ac.signal,credentials:'same-origin'});if(r.ok)info=await r.json()}finally{clearTimeout(timeout);if(active===ac)active=null}}
   const {index,lists}=tracks();
   const ahead=bufferAhead(video),bitrate=((hls.levels[index]?.bitrate||0)+(hls.audioTracks[hls.audioTrack]?.bitrate||128000))/8;
   const budget=watchCacheBudget({speed:info.networkBps,bitrate,ahead,paused:video.paused,busy:isBusy()||video.seeking||video.readyState<2||now<quiet,congested:policy?.sample().congested||info.voiceLimited,saveData:globalThis.navigator?.connection?.saveData});
   hls.config.maxBufferLength=budget.buffer;hls.config.maxMaxBufferLength=budget.buffer+6;
   const edges=[];for(const list of lists){let end=video.currentTime+ahead;for(const f of list.fragments){if(f.start+f.duration<end-.25)continue;if(f.start>end+.25||!done.has(key(f)))break;end=Math.max(end,f.start+f.duration)}edges.push(end)}
   lastState={end:edges.length?Math.min(...edges):0,bytes:info.bytes||0,limit:info.limit||768*MiB,rate:budget.rate,networkBps:info.networkBps,mode:budget.mode,enabled:info.enabled};onState(lastState);
   for(const[k,v]of done)if(v.end<video.currentTime-12)done.delete(k);
   if(!info.enabled||!budget.rate||!lists.length||done.size>=8192)return;
   const pending=new Set(foregroundKeys.values()),candidates=[];
   for(const list of lists)for(const f of list.fragments){
    const id=key(f);
    if(!id||f.gap||f.start+f.duration<=video.currentTime+ahead+.05||done.has(id)||pending.has(id))continue;
    const init=f.initSegment,initKey=key(init);
    if(initKey&&!done.has(initKey)&&!pending.has(initKey))candidates.push({f:init,start:f.start,type:'init'});
    candidates.push({f,start:f.start,type:f.type});break;
   }
   const row=candidates.sort((a,b)=>a.start-b.start||Number(b.type==='init')-Number(a.type==='init'))[0],request=row&&fragmentRequest(row.f,origin);if(!request)return;
   const ac=new AbortController(),epoch=generation;active=ac;activeKey=request.key;
   let timeout;const deadline=ms=>{clearTimeout(timeout);timeout=setTimeout(()=>ac.abort(),ms)};deadline(30000);
   try{const response=await fetcher(request.url,{signal:ac.signal,credentials:'same-origin',headers:{
    'X-Tongpin-Prefetch':'1','X-Tongpin-Preload-Bps':String(budget.rate),
    ...(budget.opportunistic?{'X-Tongpin-Preload-Opportunistic':'1'}:{}),
    ...(request.range?{Range:request.range}:{})
   }});
    if(!response.ok){quiet=Date.now()+([429,507].includes(response.status)?3000:8000);return}
    const reader=response.body?.getReader();if(reader)try{for(;;){deadline(20000);if((await reader.read()).done)break}}finally{await reader.cancel().catch(()=>{})}
    if(!closed&&!ac.signal.aborted&&epoch===generation)done.set(request.key,{end:row.type==='init'?Infinity:row.f.start+row.f.duration,type:row.type});next=70;
   }finally{clearTimeout(timeout);active=null;activeKey=null}
  }catch{}finally{checking=false;if(!closed)timer=setTimeout(()=>void tick(),next)}
 }
 for(const event of ['waiting','stalled'])video.addEventListener(event,wait);video.addEventListener('seeking',focus);
 const events=[['hlsFragLoaded',loaded],['hlsFragLoading',foreground],['hlsFragLoadEmergencyAborted',settled],['hlsError',settled]];
 for(const [name,handler] of events)hls.on(name,handler);
 timer=setTimeout(()=>void tick(),700);
 const guard=setInterval(()=>{const ahead=bufferAhead(video),mode=policy?.mode(ahead);if(mode==='voice'){if(activeKey)active?.abort();quiet=Date.now()+1500;if(infoURL&&Date.now()-priorityAt>2000){priorityAt=Date.now();void fetcher(infoURL,{headers:{'X-Tongpin-Cache-Info':'1','X-Tongpin-Load-Mode':'voice'},credentials:'same-origin',signal:AbortSignal.timeout(2000)}).catch(()=>{})}}if(activeKey&&(isBusy()||video.seeking||video.readyState<2||ahead<minReserve))interrupt()},300);
 return{reset,focus,interrupt,status:()=>({...lastState,active:!!activeKey,checking,completed:done.size}),close(){closed=true;clearTimeout(timer);clearInterval(guard);active?.abort();for(const e of ['waiting','stalled'])video.removeEventListener(e,wait);video.removeEventListener('seeking',focus);for(const [name,handler] of events)hls.off(name,handler);done.clear();foregroundKeys.clear()}};
}
