import {Readable} from 'node:stream';

const failure=(message,code)=>Object.assign(Error(message),{code});
const retryable=e=>!['TP_VIDEO_RANGE_INVALID','TP_VIDEO_SOURCE_CHANGED'].includes(e?.code)&&!/(?:\bHTTP\s*(?:401|403|404|412|429)\b|登录|验证|授权|非公开|内网|保留网络)/i.test(e?.message||'');
const rangeOf=r=>{
 const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers?.['content-range']||'');
 return m&&m.slice(1).map(Number);
};

// Repair a bounded media range at the byte where it stopped, instead of asking
// HLS to throw away the whole fragment after its much longer load timeout.
// Deadlines only run while awaiting the source: receiver backpressure, disk
// writes and voice pacing must never count as a stalled Internet connection.
export async function watchRangeFetch(fetcher,url,options,{idleMs=2500,headersMs=5000,retries=2,onEvent=()=>{}}={}){
 const m=/^bytes=(\d+)-(\d+)$/.exec(options.headers?.Range||''),start=m&&Number(m[1]),end=m&&Number(m[2]);
 if(!m||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<start||end-start>=32*1024*1024)return fetcher(url,options);
 const totalLength=end-start+1;let offset=start,attempt=0,response,iterator,controller,reference,tail=Buffer.alloc(0),closed=false;
 const parent=options.signal,stop=()=>{closed=true;controller?.abort();response?.destroy()};parent?.throwIfAborted();parent?.addEventListener('abort',stop,{once:true});
 const cleanup=()=>{parent?.removeEventListener('abort',stop);stop()};
 async function deadline(job,ms){let timer;try{return await Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>{onEvent({kind:'stall',attempt,received:offset-start});const e=failure('视频分段暂时没有返回数据','TP_VIDEO_RANGE_STALL');reject(e);controller?.abort(e);response?.destroy(e)},ms);timer.unref()})])}finally{clearTimeout(timer)}}
 function validate(r,from){
  const range=rangeOf(r),encoding=r.headers?.['content-encoding'];
  if(r.statusCode!==206||!range||range.some(n=>!Number.isSafeInteger(n))||range[0]!==from||range[1]!==end||range[2]<=end||Number(r.headers['content-length'])!==end-from+1||encoding&&!/^identity$/i.test(encoding))throw failure('视频分段范围校验失败','TP_VIDEO_RANGE_INVALID');
  if(reference&&(range[2]!==reference.total||reference.etag&&r.headers.etag&&reference.etag!==r.headers.etag))throw failure('视频来源已变化，请重新解析','TP_VIDEO_SOURCE_CHANGED');
  return range;
 }
 async function open(){
  parent?.throwIfAborted();if(closed)throw failure('视频加载已取消','ABORT_ERR');
  controller=new AbortController();const from=offset-tail.length;
  const job=Promise.resolve().then(()=>fetcher(url,{...options,signal:controller.signal,headers:{...options.headers,Range:`bytes=${from}-${end}`,...(attempt?{Connection:'close'}:{})}}));
  // Some fetch implementations ignore abort while obtaining headers. Destroy
  // their late response rather than leak a socket after the deadline.
  const owner=controller;job.then(r=>{if(owner.signal.aborted)r.destroy()},()=>{});
  response=await deadline(job,headersMs);response.on('error',()=>{});const range=validate(response,from);
  if(!reference)reference={total:range[2],etag:response.headers.etag,headers:{...response.headers},robotURL:response.robotURL};
  iterator=response[Symbol.asyncIterator]();
  let skip=tail.length,compared=0,remainder=null;
  while(skip){const n=await deadline(iterator.next(),idleMs);if(n.done)throw failure('视频分段响应不完整','TP_VIDEO_RANGE_SHORT');const take=Math.min(skip,n.value.length);if(!n.value.subarray(0,take).equals(tail.subarray(compared,compared+take)))throw failure('视频来源已变化，请重新解析','TP_VIDEO_SOURCE_CHANGED');skip-=take;compared+=take;if(n.value.length>take)remainder=n.value.subarray(take)}
  return remainder;
 }
 async function recover(error){
  response?.destroy();controller?.abort();parent?.throwIfAborted();
  if(closed||attempt>=retries||!retryable(error))throw error;
  attempt++;onEvent({kind:'resume',attempt,received:offset-start});
 }
 let first;
 try{for(;;){try{first=await open();break}catch(e){await recover(e)}}}catch(e){cleanup();throw e}
 const output=Readable.from((async function*(){
  let pending=first;
  try{
   while(offset<=end){
    try{
     const n=pending?{value:pending,done:false}:await deadline(iterator.next(),idleMs);pending=null;
     if(n.done)throw failure('视频分段响应不完整','TP_VIDEO_RANGE_SHORT');
     const chunk=Buffer.isBuffer(n.value)?n.value:Buffer.from(n.value);if(offset+chunk.length>end+1)throw failure('视频分段响应长度无效','TP_VIDEO_RANGE_INVALID');
     offset+=chunk.length;tail=Buffer.from(chunk.length>=64?chunk.subarray(-64):Buffer.concat([tail,chunk]).subarray(-64));yield chunk;
    }catch(e){await recover(e);for(;;){try{pending=await open();break}catch(next){await recover(next)}}}
   }
   onEvent({kind:'complete',attempt,received:totalLength});
  }finally{cleanup()}
 })(),{objectMode:false,highWaterMark:65536});
 output.headers=reference.headers;output.statusCode=206;output.robotURL=reference.robotURL||url;output.once('close',cleanup);output.on('error',()=>{});return output;
}
