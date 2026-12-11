import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import {constants,setPriority} from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import {noLinks} from './storage-location.mjs';
import {videoFormat} from '../lib/attachment-kind.mjs';

const day=86400000,ttl=30*day,segmentSeconds=4,videoLimit=1800*1024;
const cacheLimit=96*1024*1024;
export const previewProblem=(message,status=415)=>Object.assign(Error(message),{status});
const supportedImages=new Set(['image/png','image/jpeg','image/gif','image/webp','image/bmp']);

function processMedia(binary,args,signal,{probe=false,outputFile=false,maxBuffer=videoLimit,timeout=20000}={}){
 return new Promise((resolve,reject)=>{
  const child=execFile(binary,['-hide_banner','-nostdin','-max_alloc','100663296',...args],{encoding:'buffer',signal,windowsHide:true,timeout,maxBuffer},(err,stdout,stderr)=>{
   if(probe&&err?.code===1&&!err.killed)return resolve(stderr.toString('utf8'));
   if(err||!outputFile&&!stdout.length)return reject(previewProblem('无法生成视频预览，原文件仍可下载'));
   resolve(stdout);
  });
  if(child.pid)try{setPriority(child.pid,constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
 });
}
const input=(file,format)=>['-protocol_whitelist','file,pipe','-threads','1','-f',format,
 ...(format==='mov'?['-enable_drefs','0','-use_absolute_path','0']:[]),'-i',file];
const scale480="scale=w='min(854,iw)':h='min(480,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2";
export async function probeAttachmentVideo(binary,file,format,signal){
 const info=await processMedia(binary,input(file,format),signal,{probe:true,maxBuffer:128*1024,timeout:12000});
 const time=/Duration: (\d+):(\d+):([\d.]+)/.exec(info);
 const duration=time?Number(time[1])*3600+Number(time[2])*60+Number(time[3]):0;
 if(!duration||duration>21600||!info.split(/\r?\n/).some(line=>/Stream #.*Video:/.test(line)&&!line.includes('attached pic')))throw previewProblem('未找到可播放的视频轨道，或视频超过 6 小时');
 return duration;
}
function encodeSegment(binary,file,format,index,duration,signal){
 const start=index*segmentSeconds;
 return processMedia(binary,['-loglevel','error','-ss',String(start),...input(file,format),'-t',String(Math.min(segmentSeconds,duration-start)),
  '-map','0:V:0','-map','0:a:0?','-sn','-dn','-filter_threads','1','-vf',scale480,'-fpsmax','24','-c:v','libx264','-preset','ultrafast','-threads','1','-pix_fmt','yuv420p',
  '-crf','26','-maxrate','750k','-bufsize','1200k','-c:a','aac','-ac','2','-b:a','80k','-output_ts_offset',String(start),'-muxdelay','0','-muxpreload','0','-f','mpegts','pipe:1'],signal);
}
export async function encodePrivateVideoPreview(binary,file,format,destination,limit,signal){
 const duration=await probeAttachmentVideo(binary,file,format,signal);
 const bitrate=Math.min(620,Math.floor(limit*.82*8/1000/duration)-64);
 if(bitrate<100)throw previewProblem('视频较长，暂时没有轻量预览');
 await processMedia(binary,['-loglevel','error',...input(file,format),'-map','0:V:0','-map','0:a:0?','-sn','-dn',
  '-filter_threads','1','-vf',scale480,'-fpsmax','24','-c:v','libx264','-preset','ultrafast','-threads','1',
  '-pix_fmt','yuv420p','-b:v',bitrate+'k','-maxrate',bitrate+'k','-bufsize',2*bitrate+'k','-c:a','aac','-ac','2','-b:a','64k',
  '-movflags','+faststart','-fs',String(limit),'-f','mp4',destination],signal,{outputFile:true,timeout:120000,maxBuffer:128*1024});
 const stat=await fs.stat(destination);
 const encoded=await probeAttachmentVideo(binary,destination,'mov',signal);
 if(Math.abs(duration-encoded)>2||stat.size>limit)throw previewProblem('此视频暂时没有完整预览');
 return stat.size;
}

export class AttachmentPreviews{
 constructor(service){
  this.service=service;
  this.root=path.join(service.dataDir,'attachment-previews');
  this.abort=new AbortController();
  this.jobs=new Map();this.metadata=new Map();
  this.lastSweep=0;this.active=0;this.waiters=[];
  void this.sweep();
  this.timer=setInterval(()=>void this.sweep(),6*3600000);this.timer.unref();
 }
 async usingSlot(run){
  if(this.active>=2){
   if(this.waiters.length>=18)throw previewProblem('附件预览任务较多，请稍后重试',503);
   await new Promise(resolve=>this.waiters.push(resolve));
  }else this.active++;
  try{this.abort.signal.throwIfAborted();return await run();}
  finally{const next=this.waiters.shift();if(next)next();else this.active--;}
 }
 async sweep(){
  if(this.sweeping)return this.sweeping;
  this.lastSweep=Date.now();
  const job=(async()=>{
   const files=await fs.readdir(noLinks(this.service.dataDir,this.root),{withFileTypes:true});
   const entries=[];
   for(const entry of files){
    if(!this.service.dedicated&&entry.isFile()&&/^friend-[a-f0-9-]{36}\.(?:input|video)\.part$/.test(entry.name)){
     if(!this.lastSweepCleanup){
      const file=noLinks(this.root,path.join(this.root,entry.name));
      await fs.unlink(file).catch(()=>{});
     }
     continue;
    }
    if(!entry.isFile()||!/^([0-9a-f-]{36})_[0-9a-f]{20}-[a-z\d-]+\.(?:jpg|ts)(?:\.[a-f0-9-]{36}\.part)?$/.test(entry.name))continue;
    const file=noLinks(this.root,path.join(this.root,entry.name)),stat=await fs.stat(file).catch(()=>null);
    if(!stat)continue;
    if(entry.name.endsWith('.part')){if(Date.now()-stat.mtimeMs>day)await fs.unlink(file).catch(()=>{});continue;}
    const id=entry.name.slice(0,36);
    const attachment=this.service.db.prepare('SELECT deleted,permanent,expires FROM attachments WHERE id=?').get(id);
    if(Date.now()-stat.mtimeMs>=ttl||!attachment||attachment.deleted||!attachment.permanent&&attachment.expires<=Date.now())await fs.unlink(file).catch(()=>{});
    else entries.push({file,size:stat.size,modified:stat.mtimeMs});
   }
   let total=entries.reduce((sum,entry)=>sum+entry.size,0);
   for(const entry of entries.sort((a,b)=>a.modified-b.modified)){
    if(total<=cacheLimit)break;
    await fs.unlink(entry.file).catch(()=>{});total-=entry.size;
   }
  })().catch(()=>{}).finally(()=>{this.lastSweepCleanup=true;this.sweeping=null;});
  return this.sweeping=job;
 }
 async cache(id,key,ext,render){
  const file=path.join(this.root,id+'_'+key+'.'+ext);
  if(this.jobs.has(file))return this.jobs.get(file);
  const job=(async()=>{
   const safe=noLinks(this.service.dataDir,file),now=Date.now();
   const prior=await fs.stat(safe).catch(()=>null);
   if(prior&&now-prior.mtimeMs<ttl){const bytes=await fs.readFile(safe).catch(()=>null);if(bytes?.length)return bytes;}
   if(prior)await fs.unlink(safe).catch(()=>{});
   const bytes=await this.usingSlot(render);
   try{
    await fs.mkdir(noLinks(this.service.dataDir,this.root),{recursive:true});
    const part=noLinks(this.root,file+'.'+randomUUID()+'.part');
    try{await fs.writeFile(part,bytes,{flag:'wx'});await fs.rename(part,safe);}finally{await fs.unlink(part).catch(()=>{});}
    if(now-this.lastSweep>60000)void this.sweep();
   }catch{}
   return bytes;
  })().finally(()=>this.jobs.delete(file));
  this.jobs.set(file,job);return job;
 }
 async image(file,mime,thumb){
  if(!supportedImages.has(mime))throw previewProblem('此图片暂时没有预览');
  try{
   this.sharp??=createRequire(path.join(this.service.root,'attachment-previews.cjs'))('sharp');
   const max=thumb?256:1440,budget=thumb?12*1024:240*1024;
   for(const [size,quality] of [[max,thumb?53:76],[Math.floor(max*.74),56],[Math.floor(max*.5),43]]){
    const image=await this.sharp(file,{animated:false,limitInputPixels:40000000,failOn:'error',sequentialRead:true})
     .rotate().resize({width:size,height:size,fit:'inside',withoutEnlargement:true}).flatten({background:'#f2f4f0'})
     .jpeg({quality,mozjpeg:true}).timeout({seconds:5}).toBuffer();
    if(image.length<=budget)return image;
   }
  }catch{}
  throw previewProblem('此图片暂时没有预览，原文件仍可下载');
 }
 async video(file,name,key,allowInstall=true){
  const previous=this.metadata.get(key);
  if(previous&&Date.now()<previous.until)return previous.job;
  const format=videoFormat(name);
  if(!format)throw previewProblem('此格式暂时没有视频预览');
  const job=(async()=>{
   let binary;
   try{binary=await (allowInstall?this.service.mediaTools?.get():this.service.mediaTools?.cached());}catch{}
   if(!binary)throw previewProblem('视频解码组件暂不可用，请稍后重试',503);
   const duration=await this.usingSlot(()=>probeAttachmentVideo(binary,file,format,this.abort.signal));
   return {duration,binary,format};
  })();
  while(this.metadata.size>=48)this.metadata.delete(this.metadata.keys().next().value);
  this.metadata.set(key,{job,until:Date.now()+30*60000});
  job.catch(()=>{if(this.metadata.get(key)?.job===job)this.metadata.delete(key);});
  return job;
 }
 async serve(req,res,row,file,kind,name,checkAccess){
  const identity=createHash('sha256').update(`${row.id}:${row.sha256}:${row.size}`).digest('hex').slice(0,20);
  const finish=(type,bytes)=>{
   checkAccess();
   if(res.destroyed)return;
   res.writeHead(200,{'Content-Type':type,'Content-Length':Buffer.byteLength(bytes),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
   res.end(req.method==='HEAD'?undefined:bytes);
  };
  if(kind==='thumb'&&supportedImages.has(row.mime)||kind==='image'){
   const thumb=kind==='thumb';
   const bytes=await this.cache(row.id,identity+'-'+kind,'jpg',()=>this.image(file,row.mime,thumb));
   return finish('image/jpeg',bytes);
  }
  if(kind==='thumb'){
   const {binary,format,duration}=await this.video(file,row.name,identity+'-poster',false);
   const bytes=await this.cache(row.id,identity+'-poster','jpg',()=>processMedia(binary,['-loglevel','error','-ss',String(Math.min(duration*.14,2)),...input(file,format),'-map','0:V:0','-an','-vf','scale=256:256:force_original_aspect_ratio=decrease','-frames:v','1','-q:v','6','-f','image2pipe','-vcodec','mjpeg','pipe:1'],this.abort.signal,{maxBuffer:64*1024}));
   return finish('image/jpeg',bytes);
  }
  const {duration,binary,format}=await this.video(file,row.name,identity),count=Math.ceil(duration/segmentSeconds);
  if(kind==='video'){
   const manifest=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:'+segmentSeconds,'#EXT-X-PLAYLIST-TYPE:VOD','#EXT-X-INDEPENDENT-SEGMENTS'];
   for(let index=0;index<count;index++)manifest.push('#EXTINF:'+Math.min(segmentSeconds,duration-index*segmentSeconds).toFixed(3)+',',`part-${index}.ts`);
   return finish('application/vnd.apple.mpegurl',manifest.concat('#EXT-X-ENDLIST','').join('\n'));
  }
  const index=Number(name);
  if(!Number.isInteger(index)||index<0||index>=count)throw previewProblem('视频片段不存在',404);
  const bytes=await this.cache(row.id,identity+'-part-'+index,'ts',()=>encodeSegment(binary,file,format,index,duration,this.abort.signal));
  return finish('video/mp2t',bytes);
 }
 async close(){clearInterval(this.timer);this.abort.abort();await Promise.allSettled([...this.jobs.values(),...Array.from(this.metadata.values(),item=>item.job),this.sweeping]);}
}
