import {Readable} from 'node:stream';

// Startup reads use two bounded 1 MiB requests, not a whole-movie buffer. Each
// request keeps the existing authenticated source fetcher and redirect checks.
export async function watchBurst(fetcher,url,options,{allowed=()=>true,disabled=()=>{}}={}){
 const m=/^bytes=(\d+)-(\d+)$/.exec(options.headers?.Range||''),start=m&&Number(m[1]),end=m&&Number(m[2]),size=end-start+1;
 if(!m||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||size<1024*1024||size>32*1024*1024||!allowed())return fetcher(url,options);
 const block=Math.min(1024*1024,Math.ceil(size/2)),jobs=new Set();let next=null,standby=null,closed=false,reference;
 const stop=()=>{closed=true;for(const j of jobs){j.controller.abort();j.response?.destroy()}};
 options.signal?.throwIfAborted();options.signal?.addEventListener('abort',stop,{once:true});
 const guard=setInterval(()=>{if(!allowed())for(const job of[next,standby])if(job&&!job.done){job.cancelled=true;job.controller.abort();job.response?.destroy()}},200);guard.unref();
 const dispose=()=>{clearInterval(guard);options.signal?.removeEventListener('abort',stop);stop()};
 function launch(from){
  const to=Math.min(end,from+block-1),job={controller:new AbortController(),response:null,cancelled:false,done:false,promise:null};jobs.add(job);
  job.promise=(async()=>{
   const r=await fetcher(url,{...options,signal:job.controller.signal,headers:{...options.headers,Range:`bytes=${from}-${to}`}});job.response=r;r.on('error',()=>{});
   if(closed||job.controller.signal.aborted){r.destroy();throw Error('Video request cancelled')}
   const range=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers['content-range']||'');
   if(r.statusCode!==206||!range||Number(range[1])!==from||Number(range[2])!==to||Number(range[3])<=end||Number(r.headers['content-length'])!==to-from+1||r.headers['content-encoding']&&!/^identity$/i.test(r.headers['content-encoding']))throw Error('Unsupported bounded video range');
   const chunks=[];let length=0;for await(const chunk of r){length+=chunk.length;if(length>to-from+1)throw Error('Invalid video range length');chunks.push(chunk)}
   if(length!==to-from+1)throw Error('Truncated video range');return{body:Buffer.concat(chunks,length),headers:r.headers,robotURL:r.robotURL};
  })().then(value=>({value}),error=>({error})).finally(()=>{job.done=true;job.response?.destroy();jobs.delete(job)});
  return job;
 }
 let first=launch(start);next=launch(start+block);
 try{
  const initial=await first.promise;if(initial.error)throw initial.error;reference={headers:initial.value.headers,robotURL:initial.value.robotURL};
  const output=Readable.from((async function*(){
   try{
    let current=first;
    for(let at=start;at<=end;at+=block){
     if(closed)throw Error('Video request cancelled');standby=null;
     let result=await current.promise;if(current.cancelled&&!options.signal?.aborted&&!closed)result=await launch(at).promise;if(result.error)throw result.error;const value=result.value;
     if(reference.headers['content-range'].split('/')[1]!==value.headers['content-range'].split('/')[1]||reference.headers.etag&&value.headers.etag&&reference.headers.etag!==value.headers.etag)throw Error('Video source changed');
     const following=at+block<=end?(next||launch(at+block)):null;next=null;
     if(at+2*block<=end&&allowed())next=launch(at+2*block);standby=following;
     for(let offset=0;offset<value.body.length;offset+=65536)yield value.body.subarray(offset,offset+65536);
     current=following;
    }
   }catch(e){if(!options.signal?.aborted)disabled();throw e}finally{dispose()}
  })(),{objectMode:false,highWaterMark:65536});output.on('close',dispose);output.on('error',()=>{});output.statusCode=206;output.robotURL=reference.robotURL||url;output.headers={...reference.headers,'content-length':String(size),'content-range':`bytes ${start}-${end}/${reference.headers['content-range'].split('/')[1]}`};return output;
 }catch(e){dispose();await Promise.all([...jobs].map(j=>j.promise));options.signal?.throwIfAborted();disabled();return fetcher(url,options)}
}
