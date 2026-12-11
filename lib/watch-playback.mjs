import {watchLevelQuality} from './watch-quality.mjs';

export function defaultWatchLevel(levels){
 const rows=levels.map((level,index)=>({index,quality:watchLevelQuality(level),avc:/avc1/i.test(level.videoCodec||level.codecs||level.attrs?.CODECS||'')})).filter(r=>r.quality>0).sort((a,b)=>a.quality-b.quality||Number(b.avc)-Number(a.avc));
 const chosen=rows.find(r=>r.quality===1080)||rows.filter(r=>r.quality<1080).at(-1)||rows[0];return chosen?{index:chosen.index,quality:chosen.quality}:{index:-1,quality:0};
}

// Preload only bounded local manifests. Actual video segments continue through
// Hls.js and its existing buffer/transport budgets, never this background task.
/** @param {any} hls @param {HTMLVideoElement} video @param {{fetcher?: typeof fetch, origin?: string, isBusy?: ()=>boolean, interval?: number}} options */
export function watchIndexWarmer(hls,video,{fetcher=fetch,origin=location.origin,isBusy=()=>Boolean(false),interval=3000}={}){
 const done=new Set(),tried=new Set();let stopped=false,active=null,quietUntil=0;
 const address=index=>{
  const value=hls.levels[index]?.url?.[0];if(!value)return null;
  const u=new URL(value,origin);return u.origin===origin&&/^\/watch-media\/[a-f0-9]{48}\/[a-f0-9]{32}$/.test(u.pathname)&&!u.search?u.href:null;
 };
 async function prepare(index){
  const url=address(index);if(!url||done.has(url)||hls.levels[index]?.details)return;
  // An explicit selection takes priority over speculative work.
  active?.abort();const ac=new AbortController();active=ac;const timeout=setTimeout(()=>ac.abort(),10000);
  try{const response=await fetcher(url,{signal:ac.signal,credentials:'same-origin'});if(!response.ok)throw Error('视频画质暂时无法加载，请重试');
   const reader=response.body?.getReader();let size=0;if(reader)try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>1048576)throw Error('视频画质信息过大');}}finally{await reader.cancel().catch(()=>{})}
   if(!ac.signal.aborted&&!stopped)done.add(url);
  }finally{clearTimeout(timeout);if(active===ac)active=null;}
 }
 const stopPending=()=>{quietUntil=Date.now()+8000;active?.abort();};video.addEventListener('waiting',stopPending);
 const timer=setInterval(()=>{
  if(stopped||active||isBusy()||Date.now()<quietUntil||video.readyState<3)return;
  let ahead=0;for(let i=0;i<video.buffered.length;i++)if(video.buffered.start(i)<=video.currentTime+.1&&video.buffered.end(i)>video.currentTime)ahead=video.buffered.end(i)-video.currentTime;
  if(ahead<18)return;
  const next=hls.levels.map((l,index)=>({index,q:watchLevelQuality(l)})).sort((a,b)=>Math.abs(a.q-1080)-Math.abs(b.q-1080)).find(r=>{const u=address(r.index);return u&&!done.has(u)&&!tried.has(u)&&!hls.levels[r.index].details});
  if(next){tried.add(address(next.index));void prepare(next.index).catch(()=>{});}
 },interval);
 return{prepare,interrupt:stopPending,close(){stopped=true;clearInterval(timer);stopPending();video.removeEventListener('waiting',stopPending);done.clear();tried.clear();}};
}
