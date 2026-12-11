import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {open, realpath, stat} from 'node:fs/promises';
import {constants, setPriority} from 'node:os';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';

const formats={mp4:'mov',m4v:'mov',mov:'mov',webm:'matroska',mkv:'matroska',avi:'avi',flv:'flv',ts:'mpegts',m2ts:'mpegts',mts:'mpegts',mpg:'mpeg',mpeg:'mpeg',vob:'mpeg',wmv:'asf',asf:'asf',ogv:'ogg','3gp':'mov'};
const segmentSeconds=6;
const invalid=(text,status=400)=>Object.assign(Error(text),{status});
function run(binary,args,{signal,probe=false}={}){
 return new Promise((resolve,reject)=>{
  const child=execFile(binary,['-hide_banner','-nostdin',...args],{signal,encoding:'buffer',windowsHide:true,timeout:probe?12000:18000,maxBuffer:probe?256*1024:12*1024*1024},(error,stdout,stderr)=>{
   if(probe){if(signal?.aborted||error?.killed||error?.code!==1&&error)reject(error);else resolve(stderr.toString('utf8'));return}
   if(error||!stdout.length)reject(error||invalid('未能解码这段视频'));else resolve(stdout);
  });
  if(child.pid)try{setPriority(child.pid,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
 });
}
function input(file,format){return ['-protocol_whitelist','file,pipe','-f',format,'-i',file]}
function identity(info){return `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}`}

export async function localWatchFile(value, getFFmpeg, signal){
 if(typeof value!=='string'||value.length>1000||!path.isAbsolute(value)||value.includes('\0')||process.platform==='win32'&&!/^[a-z]:[\\/]/i.test(value))throw invalid('请选择视频文件，或输入完整的本机文件路径');
 const original=path.resolve(value),ext=path.extname(original).slice(1).toLowerCase(),format=Object.hasOwn(formats,ext)&&formats[ext];
 if(!format)throw invalid('暂不支持此文件格式。可选 MP4、WebM、MKV、MOV、AVI、FLV、TS、MPEG、WMV 等视频');
 const file=await realpath(original).catch(()=>{throw invalid('找不到这个视频文件，请重新选择')});
 if(process.platform==='win32'&&!/^[a-z]:[\\/]/i.test(file))throw invalid('请选择存放在本机磁盘上的视频');
 const info=await stat(file);
 if(!info.isFile()||!Number.isSafeInteger(info.size)||!info.size)throw invalid('请选择有效的视频文件');
 const ffmpeg=await getFFmpeg();signal.throwIfAborted();
 const details=await run(ffmpeg,input(file,format),{signal,probe:true}).catch(error=>{signal.throwIfAborted();throw invalid('无法读取视频，文件可能损坏或加密')});
 const time=/Duration: (\d+):(\d+):([\d.]+)/.exec(details);
 const video=details.split(/\r?\n/).find(line=>/Stream #.*Video:/.test(line)&&!line.includes('attached pic'))||'';
 const audio=details.split(/\r?\n/).filter(line=>/Stream #.*Audio:/.test(line));
 const duration=time?Number(time[1])*3600+Number(time[2])*60+Number(time[3]):0;
 if(!video||!duration||duration>21600)throw invalid('未找到可播放的视频轨道，或视频超过 6 小时');
 const directMp4=['mp4','m4v'].includes(ext)&&/Video: h264\b/.test(video)&&/\byuvj?420p\b/.test(video)&&audio.every(line=>/Audio: aac\b/.test(line));
 const directWebm=ext==='webm'&&/Video: (?:vp8|vp9|av1)\b/.test(video)&&audio.every(line=>/Audio: (?:opus|vorbis)\b/.test(line));
 const kind=directMp4?'mp4':directWebm?'webm':'hls';
 const root=randomBytes(16).toString('hex'),prefix=root.slice(0,24),count=Math.ceil(duration/segmentSeconds);
 const cache=new Map(),jobs=new Map(),active=new AbortController();let cachedBytes=0,software=false;
 const uri=(ticket,asset)=>'/watch-media/'+ticket+'/'+asset;
 const assetAt=i=>prefix+i.toString(16).padStart(8,'0');
 const fileIdentity=identity(info),title=path.basename(original,path.extname(original)).replace(/[\x00-\x1f]/g,' ').slice(0,80);
 function check(current){if(identity(current)!==fileIdentity)throw invalid('发起人的视频文件已变动，请重新开启一起看',410)}
 function segment(index){
  if(cache.has(index))return cache.get(index);
  if(jobs.has(index))return jobs.get(index);
  if(jobs.size>=2)throw invalid('视频正在解码，请稍后',503);
  const begin=index*segmentSeconds,end=Math.min(segmentSeconds,duration-begin);
  const decode=[...input(file,format),'-map','0:V:0','-map','0:a:0?','-sn','-dn','-t',end.toFixed(3),'-filter_threads','2','-vf',"scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",'-c:v','libx264','-preset','veryfast','-threads','2','-pix_fmt','yuv420p','-crf','22','-maxrate','5M','-bufsize','8M','-fpsmax','30','-c:a','aac','-b:a','160k','-ac','2','-output_ts_offset',String(begin),'-muxdelay','0','-muxpreload','0','-f','mpegts','pipe:1'];
  const seek=['-loglevel','error','-ss',String(begin),'-threads','2'];
  const job=(async()=>{check(await stat(file));
   let bytes;
   try{bytes=await run(ffmpeg,[...seek,...(software?[]:['-hwaccel','auto']),...decode],{signal:active.signal})}
   catch{if(software||active.signal.aborted)throw invalid('视频片段无法解码');software=true;bytes=await run(ffmpeg,[...seek,...decode],{signal:active.signal}).catch(()=>{throw invalid('视频片段无法解码')})}
   if(active.signal.aborted)throw invalid('一起看已结束',410);
   while(cache.size&&cachedBytes+bytes.length>32*1024*1024){const oldest=cache.keys().next().value;cachedBytes-=cache.get(oldest).length;cache.delete(oldest)}
   cache.set(index,bytes);cachedBytes+=bytes.length;return bytes;
  })().finally(()=>jobs.delete(index));
  jobs.set(index,job);return job;
 }
 async function serve(ticket,asset,req,res,headers){
  if(kind==='hls'){
   if(asset===root){
    const body=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:'+segmentSeconds,'#EXT-X-PLAYLIST-TYPE:VOD','#EXT-X-MEDIA-SEQUENCE:0','#EXT-X-INDEPENDENT-SEGMENTS'];
    for(let i=0;i<count;i++)body.push('#EXTINF:'+Math.min(segmentSeconds,duration-i*segmentSeconds).toFixed(3)+',',uri(ticket,assetAt(i)));
    res.writeHead(200,{...headers,'Content-Type':'application/vnd.apple.mpegurl'});res.end(body.concat('#EXT-X-ENDLIST').join('\n')+'\n');return;
   }
   const index=asset.startsWith(prefix)?Number.parseInt(asset.slice(24),16):NaN;
   if(!Number.isInteger(index)||index>=count)throw invalid('视频片段不存在',404);
   const bytes=await segment(index);
   if(!res.destroyed){res.writeHead(200,{...headers,'Content-Type':'video/mp2t','Content-Length':String(bytes.length)});res.end(bytes)}
   return;
  }
  if(asset!==root)throw invalid('视频文件不存在',404);
  const handle=await open(file,'r');
  try{
   check(await handle.stat());
   const total=info.size,range=req.headers.range;let start=0,end=total-1;
   if(range){
    const bounds=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!bounds||!bounds[1]&&!bounds[2])throw invalid('视频读取范围无效',416);
    if(bounds[1]){start=Number(bounds[1]);if(bounds[2])end=Math.min(end,Number(bounds[2]));}
    else start=Math.max(0,total-Number(bounds[2]));
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end){res.writeHead(416,{...headers,'Content-Range':`bytes */${total}`});res.end();return}
   }
   if(res.destroyed)return;
   res.writeHead(range?206:200,{...headers,'Content-Type':kind==='mp4'?'video/mp4':'video/webm','Accept-Ranges':'bytes','Content-Length':String(end-start+1),...(range?{'Content-Range':`bytes ${start}-${end}/${total}`}:{})});
   await pipeline(handle.createReadStream({start,end,autoClose:false}),res);
  }finally{await handle.close()}
 }
 return{kind,title,root,serve,close(){active.abort();cache.clear()},warm(){if(kind==='hls')void segment(0).catch(()=>{})}};
}
