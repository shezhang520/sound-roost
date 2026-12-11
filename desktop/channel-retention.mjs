import {Transform} from 'node:stream';
import {statfsSync} from 'node:fs';
import {statfs} from 'node:fs/promises';

export const CHANNEL_RELAY_TIME=60*60*1000;
const MiB=1024*1024;

export function diskSpace(directory){
 try{
  const {bsize,blocks,bavail}=statfsSync(directory,{bigint:true});
  const total=Number(bsize*blocks),free=Number(bsize*bavail);
  return {total,free,low:free<Math.max(256*MiB,Math.min(2048*MiB,total*.1)),available:true};
 }catch{return {total:null,free:null,low:false,available:false};}
}

export function checkUploadSpace(directory,bytes=0){
 const disk=diskSpace(directory);
 requireUploadSpace(disk.free,disk.available,bytes);
}

function requireUploadSpace(free,available,bytes){
 if(available&&free-bytes<128*MiB)throw Object.assign(Error('服务器附件磁盘空间不足，上传未保存，请联系房主清理空间后重试'),{status:507,code:'STORAGE_LOW'});
}

export async function checkUploadSpaceInPool(directory,bytes=0){
 let stats;
 try{stats=await statfs(directory,{bigint:true})}catch{return;}
 requireUploadSpace(Number(stats.bavail*stats.bsize),true,bytes);
}

export class ChannelTransferRates {
 constructor(){this.next=new Map();}
 limit(room,bytesPerSecond){
  let timer=null,finish=null;
  const schedule=this.next;
  return new Transform({
   transform(chunk,_encoding,done){
    const now=Date.now(),after=Math.max(now-60,schedule.get(room)||0)+1000*chunk.length/bytesPerSecond;
    schedule.set(room,after);
    if(after<=now){done(null,chunk);return;}
    finish=done;
    timer=setTimeout(()=>{timer=null;finish=null;done(null,chunk)},after-now);
   },
   destroy(error,done){
    if(timer!==null){clearTimeout(timer);const pending=finish;timer=null;finish=null;pending?.(error||Error('传输已取消'));}
    done(error);
   }
  });
 }
}
