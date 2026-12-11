// Authenticated video-only transport. It never carries microphone/voice packets.
// The host requests opaque asset IDs from the resolving participant, not URLs or cookies.
// A credit window caps queued data per request at 1 MiB (256 KiB for older peers); slow viewers apply backpressure.
import https from 'node:https';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {Readable} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket,WebSocketServer} from 'ws';
import {localUser,ensureRemote} from './accounts.mjs';

const assetID=/^[a-f0-9]{32}$/,sourceID=/^[a-f0-9]{48}$/;
const fail=(m,status=400)=>Object.assign(Error(m),{status});
const send=(ws,v)=>{if(ws.readyState===1)ws.send(JSON.stringify(v))};
const headersOf=h=>Object.fromEntries(['content-type','content-length','content-range','accept-ranges'].filter(k=>typeof h[k]==='string'&&h[k].length<200&&!/[\r\n]/.test(h[k])).map(k=>[k,h[k]]));
const voiceSafeRate=24*1024;

export class WatchRelay{
 constructor(service,agent){this.s=service;this.agent=agent;this.hosts=new Map();this.publishers=new Map();this.wss=new WebSocketServer({noServer:true,maxPayload:65536,perMessageDeflate:false});this.timer=setInterval(()=>this.sweep(),10000);this.timer.unref()}
 access(req,id){if(req.headers.origin)throw fail('请使用同频客户端',403);const u=new URL(req.url,'https://tongpin.local'),entry=this.s.watchSources.values.get(id);if(!entry||entry.source.kind!=='relay')throw fail('一起看已结束，请重新解析',410);const a=this.s.watchSources.access(req.headers.cookie||'',u.searchParams.get('room'),true,(req.p2pIngress?'p2p':req.socket.remoteAddress||''),entry.group);if(entry.room!==a.room.id)throw fail('视频不属于此频道',403);return{...a,entry,u}}
 upgrade(req,socket,head){try{const u=new URL(req.url,'https://tongpin.local'),id=u.searchParams.get('id');if(!sourceID.test(id||''))throw fail('无效的视频会话');const a=this.access(req,id);if(a.entry.owner!==a.user.id)throw fail('只有视频发起人可以提供此媒体',403);
  this.wss.handleUpgrade(req,socket,head,ws=>{this.hosts.get(id)?.ws.terminate();const state={id,ws,req,pending:new Map(),alive:true,window:a.u.searchParams.get('window')==='32'?32:8};this.hosts.set(id,state);ws.on('pong',()=>state.alive=true);ws.on('message',(data,binary)=>this.message(state,data,binary));ws.on('error',()=>{});ws.on('close',()=>{if(this.hosts.get(id)===state)this.hosts.delete(id);for(const p of state.pending.values())p.finish(fail('视频发起人的连接已断开',502))});send(ws,{type:'ready'})});
 }catch{socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy()}}
 message(state,data,binary){try{
  if(binary){
   if(data.length<17||data.length>32784)throw Error();
   const id=data.subarray(0,16).toString('hex'),p=state.pending.get(id);
   if(!p)return;
   if(!p.head||p.credit<=0||p.ended)throw Error();
   p.credit--;p.touch();p.chunks.push(data.subarray(16));
   if(!p.flushing)void this.flush(state,p);
   return;
  }
  if(data.length>4096)throw Error();const m=JSON.parse(data);const p=state.pending.get(m.id);if(!p)return;p.touch();
  if(m.type==='head'){if(p.head||![200,206].includes(m.status))throw Error();p.head=true;const headers=headersOf(m.headers||{});p.res.writeHead(m.status,{...headers,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});}
  else if(m.type==='end'){if(!p.head)throw Error();p.ended=true;if(!p.flushing)p.finish()}
  else if(m.type==='error')p.finish(fail('视频源暂不可用，请让发起人重新开启一起看',502));else throw Error();
 }catch{state.ws.close(1008,'Invalid video transport')}}
 async flush(state,p){
  p.flushing=true;
  try{
   while(!p.done&&p.chunks.length){
    const chunk=p.chunks.shift();
    for(let offset=0;offset<chunk.length;){
     const receiver=this.s.mediaPeers?.get(p.peer),voiceBusy=this.s.voiceNeedsHeadroom(receiver);
     const size=Math.min(chunk.length-offset,voiceBusy?4096:32768);
     if(voiceBusy){
      const now=performance.now(),at=Math.max(now,receiver.watchSendAt||0);
      receiver.watchSendAt=at+size/voiceSafeRate*1000;
      if(at>now)await delay(at-now,undefined,{signal:p.signal});
     }else if(receiver)receiver.watchSendAt=0;
     if(p.done)return;
     if(!p.res.write(chunk.subarray(offset,offset+size)))await once(p.res,'drain',{signal:p.signal});
     offset+=size;p.touch();
    }
    p.credit++;send(state.ws,{type:'credit',id:p.id,n:1});
   }
   if(!p.done&&p.ended)p.finish();
  }catch(error){if(!p.done)p.finish(error)}
  finally{p.flushing=false}
 }
 async serve(req,res){const u=new URL(req.url,'https://tongpin.local'),id=u.searchParams.get('id'),asset=u.searchParams.get('asset');if(req.method!=='GET'||!sourceID.test(id||'')||!assetID.test(asset||''))throw fail('视频请求无效');const a=this.access(req,id),watch=JSON.parse(a.room.watch||'null');if(watch?.sourceId!==id||watch.session!==u.searchParams.get('session'))throw fail('一起看已结束或已切换',410);const state=this.hosts.get(id);if(!state||state.ws.readyState!==1)throw fail('视频发起人暂未连接，请稍后重试',503);const range=req.headers.range;if(range&&!/^bytes=\d*-\d*$/.test(range))throw fail('视频范围请求无效');if(state.pending.size>=32||[...state.pending.values()].filter(v=>v.user===a.user.id).length>=6)throw fail('视频加载请求过多，请稍后',429);
   const request=randomBytes(16).toString('hex');return new Promise(resolve=>{
    let timer;
    const controller=new AbortController(),p={id:request,user:a.user.id,peer:a.peer,res,head:false,done:false,ended:false,flushing:false,credit:state.window,chunks:[],signal:controller.signal,
     touch(){clearTimeout(timer);timer=setTimeout(()=>p.finish(fail('视频加载超时，请重试',504)),30000);timer.unref()},
     finish(error){
      if(p.done)return;
      p.done=true;clearTimeout(timer);controller.abort();p.chunks.length=0;state.pending.delete(request);send(state.ws,{type:'cancel',id:request});
      if(error){if(!res.headersSent){res.writeHead(error.status||502,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:error.message}))}else res.destroy()}else res.end();
      resolve();
     }};
    state.pending.set(request,p);p.touch();res.once('close',()=>p.finish());
    send(state.ws,{type:'request',id:request,asset,range,credit:state.window,loadMode:['burst','voice'].includes(req.headers['x-tongpin-load-mode'])?req.headers['x-tongpin-load-mode']:'normal',prefetch:req.headers['x-tongpin-prefetch']==='1',preview:req.headers['x-tongpin-preview']==='1',rate:Math.max(32768,Math.min(67108864,Number(req.headers['x-tongpin-preload-bps'])||262144))});
   });
 }
 async endpoint(room){const user=await localUser(this.s);if(!user)throw fail('请先登录',401);const target=this.s.target;if(target){await ensureRemote(this.s,user);if(this.s.target!==target)throw fail('频道已切换');return{...target,cookie:this.s.jars.get(target.fp)||'',local:user.id,target}}await this.s.identity();const roomPort=this.s.roomPorts.config(room)?.port||this.s.port;return{address:'127.0.0.1',port:roomPort,fp:this.s.fp,cookie:this.s.jars.get('local')||'',local:user.id,target:null}}
 async publish({ticket,room,group='',id}){
  if(this.publishers.has(id))return;const session=this.s.watchMedia.sessions.get(ticket);if(!session)throw fail('视频会话已过期');const endpoint=await this.endpoint(room);if(!endpoint.target){const port=this.s.roomPorts.config(room)?.port;if(port)endpoint.port=port}const agent=this.agent(endpoint.fp,endpoint),ws=new WebSocket('wss://'+endpoint.address+':'+endpoint.port+'/watch-relay?'+new URLSearchParams({room,id,window:'32'}),{agent,headers:{Cookie:endpoint.cookie},handshakeTimeout:12000,perMessageDeflate:false,maxPayload:8192});const tasks=new Map();session.shared=true;
  const close=()=>{for(const task of tasks.values()){task.cancelled=true;task.input?.destroy();task.wake?.()}tasks.clear();agent.destroy();if(this.publishers.get(id)?.ws===ws)this.publishers.delete(id);session.shared=false;if(session.released)this.s.watchMedia.drop(ticket)};
  this.publishers.set(id,{ws,room,group,ticket,endpoint});ws.on('error',()=>{});ws.once('close',close);
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.terminate();reject(fail('视频共享连接超时'))},12000);ws.once('close',()=>{clearTimeout(timer);reject(fail('视频共享连接已断开'))});ws.on('message',(raw)=>{try{const m=JSON.parse(raw);if(m.type==='ready'){clearTimeout(timer);resolve();return}if(m.type==='request'){
   if(!assetID.test(m.id||'')||!assetID.test(m.asset||'')||tasks.has(m.id)||tasks.size>=32||![8,32].includes(m.credit))throw Error();if(m.range&&!/^bytes=\d*-\d*$/.test(m.range))throw Error();
   const task={credit:m.credit,window:m.credit,cancelled:false,wake:null,input:null};tasks.set(m.id,task);void(async()=>{try{task.input=await this.s.watchMedia.open(ticket,m.asset,m.range,{loadMode:['burst','voice'].includes(m.loadMode)?m.loadMode:'normal',prefetch:m.prefetch===true,preview:m.preview===true,rate:Math.max(32768,Math.min(67108864,Number(m.rate)||262144))});if(task.cancelled){task.input.destroy();return}send(ws,{type:'head',id:m.id,status:task.input.statusCode,headers:headersOf(task.input.headers)});for await(const bytes of task.input){for(let offset=0;offset<bytes.length;offset+=32768){while(!task.cancelled&&task.credit<=0)await new Promise(r=>task.wake=r);if(task.cancelled||ws.readyState!==1)return;task.credit--;await new Promise((r,j)=>ws.send(Buffer.concat([Buffer.from(m.id,'hex'),bytes.subarray(offset,offset+32768)]),{binary:true},e=>e?j(e):r()));}}send(ws,{type:'end',id:m.id})}catch{if(!task.cancelled)send(ws,{type:'error',id:m.id})}finally{task.input?.destroy();tasks.delete(m.id)}})();
   }else{const task=tasks.get(m.id);if(!task)return;if(m.type==='credit'){if(m.n!==1||task.credit>=task.window)throw Error();task.credit++;task.wake?.();task.wake=null}else if(m.type==='cancel'){task.cancelled=true;task.input?.destroy();task.wake?.()}else throw Error()}
  }catch{ws.close(1008,'Invalid video request')}})});
 }
 async receiver({room,session,id}){const endpoint=await this.endpoint(room),agent=this.agent(endpoint.fp,endpoint);let closed=false;const close=()=>{closed=true;agent.destroy()};const fetcher=async(url,options={})=>{
  if(closed||this.s.target!==endpoint.target||(await localUser(this.s))?.id!==endpoint.local)throw fail('频道或登录身份已切换',410);const asset=new URL(url).pathname.slice(1);if(!assetID.test(asset))throw fail('视频资源无效');
  const response=await new Promise((resolve,reject)=>{const req=https.request({hostname:endpoint.address,port:endpoint.port,agent,path:'/api/watch-stream?'+new URLSearchParams({room,session,id,asset}),headers:{Cookie:endpoint.cookie,'X-Tongpin-Load-Mode':['burst','voice'].includes(options.loadMode)?options.loadMode:'normal',...(options.background?{'X-Tongpin-Prefetch':'1','X-Tongpin-Preload-Bps':String(Math.max(32768,Math.min(67108864,Number(options.preloadBps)||262144)))}:{}),...(options.preview?{'X-Tongpin-Preview':'1'}:{}),...(options.headers?.Range?{Range:options.headers.Range}:{})},signal:options.signal},res=>{if(![200,206].includes(res.statusCode)){res.resume();reject(fail('发起人共享的视频暂时无法加载，请刷新一起看',res.statusCode));return}resolve(res)});req.setTimeout(30000,()=>req.destroy(Error('视频传输超时')));req.on('error',reject);req.end()});
  if(/mpegurl/.test(response.headers['content-type']||'')){const chunks=[];let n=0;for await(const b of response){n+=b.length;if(n>1048576){response.destroy();throw fail('播放列表过大')}chunks.push(b)}const text=Buffer.concat(chunks).toString('utf8').replace(/\/watch-media\/[a-f0-9]{48}\/([a-f0-9]{32})/g,(_,asset)=>'https://watch-relay.invalid/'+asset);const stream=Readable.from([Buffer.from(text)]);stream.headers={'content-type':'application/vnd.apple.mpegurl'};stream.statusCode=200;return stream}
  return response;
 };return{fetcher,close}}
 sweep(){for(const[id,h]of this.hosts){try{const a=this.access(h.req,id);if(!h.alive)throw Error();h.alive=false;h.ws.ping();for(const p of h.pending.values())if(!this.s.db.prepare('SELECT 1 FROM peers WHERE user_id=? AND room_id=? AND voice_group=? AND seen>?').get(p.user,a.room.id,a.room.group,Date.now()-65000))p.finish(fail('已离开频道',403))}catch{h.ws.terminate()}}for(const p of this.publishers.values())if(this.s.target!==p.endpoint.target)p.ws.terminate()}
 close(){clearInterval(this.timer);for(const h of this.hosts.values())h.ws.terminate();for(const p of this.publishers.values())p.ws.terminate();this.hosts.clear();this.publishers.clear();this.wss.close()}
}
