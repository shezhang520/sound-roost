import {randomBytes} from 'node:crypto';
import {localUser,ensureRemote} from './accounts.mjs';
import {CHUNK,previewLimits} from './friend-chat-crypto.mjs';
import {videoFormat} from '../lib/attachment-kind.mjs';

const idPattern='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const idCheck=new RegExp('^'+idPattern+'$');
const friendKey=/^[A-Za-z0-9_-]{43}$/;
const tokenCheck=/^[a-f0-9]{64}$/;
const root='/desktop/attachment-viewer/';
const expired='预览已失效，请从聊天中重新打开。';
const failure=(message,status=400)=>Object.assign(Error(message),{status});

function fileItem(item){
 if(!item||!idCheck.test(item.id)||typeof item.name!=='string'||!item.name||item.name.length>480||typeof item.url!=='string')return;
 const channel='/api/files/'+item.id;
 if(item.url===channel)return {...item,channel:true};
 if(!item.url.startsWith('/desktop/friends/file?'))return;
 const url=new URL(item.url,'http://127.0.0.1');
 const peer=url.searchParams.get('peer'),id=url.searchParams.get('id'),t=url.searchParams.get('t');
 const original='/desktop/friends/file?'+new URLSearchParams({peer,id,t});
 if(url.pathname==='/desktop/friends/file'&&peer&&friendKey.test(peer)&&id===item.id&&t&&tokenCheck.test(t)&&item.url===original)return {...item,peer};
}

function json(res,value){
 res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
 res.end(JSON.stringify(value));
}

export class AttachmentViewers{
 constructor(service){this.service=service;this.sessions=new Map()}

 async serve(req,res,url){
  const service=this.service;
  const action=url.pathname.slice(root.length).split('/');
  if(action.length===1&&['open','close'].includes(action[0])){
   if(req.method!=='POST'||req.headers['x-tongpin-token']!==service.gatewayToken)throw failure('无权访问此预览',403);
   const data=JSON.parse((await service.body(req,125000)).toString());
   if(action[0]==='close'){
    const previous=this.sessions.get(data.key);
    if(previous){previous.abort.abort();this.sessions.delete(data.key)}
    return json(res,{ok:true});
   }
   return json(res,await this.open(data));
  }

  const [key,id,...rest]=action,part=rest.join('/');
  const session=this.sessions.get(key),item=session?.items.get(id);
  if(!item)throw failure(expired,404);
  await this.assertAccount(session);
  if(part==='destinations'&&req.method==='POST'&&req.headers.origin===service.gatewayOrigin){
   const query=JSON.parse((await service.body(req,4096)).toString());
   return json(res,await this.destinations(session,query));
  }
  if(part==='forward'&&req.method==='POST'&&req.headers.origin===service.gatewayOrigin){
   const data=JSON.parse((await service.body(req,4096)).toString());
   if(session.sending)throw failure('正在转发附件…',409);
   session.sending=true;
   const stop=new AbortController();
   res.once('close',()=>stop.abort());
   try{return json(res,await this.forward(session,item,data,key,stop.signal))}
   finally{session.sending=false}
  }
  if(part==='upload')return this.upload(req,res,session,item);
  if(!['GET','HEAD'].includes(req.method))throw failure('请求方式无效',405);
  req.url=item.url;
  if(item.channel){
   if(/^preview\/(?:image|thumb|index\.m3u8|part-\d{1,6}\.ts)$/.test(part))req.url+='/'+part;
   else if(part!=='original')throw failure('此附件没有预览',404);
   return service.gatewayFiles(req,res,{target:session.target,cookie:session.cookie});
  }
  if(part==='original'&&req.method==='GET')return service.friends.chat.download(req,res,new URL(item.url,service.gatewayOrigin));
  const kind={'preview/image':'image','preview/thumb':'thumb','preview/video':'video'}[part];
  if(!kind)throw failure('此附件没有预览',404);
  const source=new URL(item.url.replace('/file?','/preview?'),service.gatewayOrigin);
  source.searchParams.set('kind',kind);
  return service.friends.chat.preview(req,res,source);
 }

 async open(data){
  const service=this.service,target=service.target,friendSource=service.friends.source;
  const user=await localUser(service);
  if(!user)throw failure('请先登录',401);
  if(!Array.isArray(data.items)||data.items.length<1||data.items.length>80)throw failure('附件预览无效');
  const items=new Map();
  for(const value of data.items){
   const item=fileItem(value);
   if(!item||items.has(item.id)||(item.image!==true&&!videoFormat(item.name)))throw failure('附件预览无效');
   items.set(item.id,item);
  }
  const first=items.values().next().value;
  if([...items.values()].some(item=>item.channel!==first.channel||item.peer!==first.peer))throw failure('附件预览无效');
  if(first.channel&&target)await ensureRemote(service,user);
  if(first.channel&&service.target!==target||!first.channel&&service.friends.source!==friendSource)throw failure(expired,409);
  const scope={
   account:user.id,target,friendSource,items,abort:new AbortController(),
   cookie:service.jars.get(target?.fp||'local')||'',localCookie:service.jars.get('local')||'',
  };
  // Normally one window per media type. Retire stale grants if a window exited before releasing them.
  while(this.sessions.size>=12){
   const previous=this.sessions.keys().next().value;
   this.sessions.get(previous).abort.abort();this.sessions.delete(previous);
  }
  const key=randomBytes(24).toString('base64url');
  this.sessions.set(key,scope);
  return {key};
 }

 async assertAccount(session){
  const user=await localUser(this.service);
  if(!user||user.id!==session.account||session.abort.signal.aborted)throw failure(expired,401);
  if(!session.items.values().next().value.channel&&session.friendSource!==this.service.friends.source)throw failure(expired,409);
 }

 async roomRead(session,mode,url){
  if(!['source','local'].includes(mode))throw failure('转发目标无效');
  const target=mode==='source'?session.target:null,service=this.service;
  if(mode==='source'&&!target)throw failure('转发目标无效');
  const response=target
   ? await service.remoteRequest(target,url,{method:'GET',cookie:session.cookie})
   : await service.core('GET',url,null,session.localCookie);
  const status=response.status,body=response instanceof Response?await response.json():JSON.parse(response.body);
  return {status,body};
 }

 async destinations(session,{room,mode}){
  if(room){
   if(typeof room!=='string'||!idCheck.test(room))throw failure('转发目标无效');
   const endpoint='/api/room/groups?'+new URLSearchParams({room});
   const result=await this.roomRead(session,mode,endpoint);
   if(result.status===404)return {groups:[]};
   if(result.status!==200)throw failure(result.body.error||'无法读取频道分组',result.status);
   return {groups:(result.body.groups||[]).filter(group=>group.kind==='text'&&group.allowed===true)
    .map(({id,name,customName})=>({id,name,customName}))};
  }
  const sources=session.target?['source','local']:['local'];
  const [contacts,...list]=await Promise.allSettled([
   this.service.friends.state(),
   ...sources.map(mode=>this.roomRead(session,mode,'/api/rooms')),
  ]);
  const state=contacts.status==='fulfilled'?contacts.value:null;
  const friends=state?.chatVersion&&!state.error?(state.contacts||[]).filter(friend=>friend.state==='accepted')
   .map(({key,name})=>({id:key,name})):[];
  const rooms=list.flatMap((result,i)=>result.status==='fulfilled'&&result.value.status===200
   ? (result.value.body.rooms||[]).filter(room=>room.status==='active')
    .map(({id,name})=>({id,name,mode:sources[i]})) : []);
  return {friends,rooms};
 }

 async forward(session,item,data,key,requestSignal){
  const controller=new AbortController(),signal=AbortSignal.any([session.abort.signal,requestSignal,controller.signal]);
  let uploaded,peer;
  try{
   const service=this.service,friendSource=service.friends.source;
   let path;
   if(data.kind==='channel'){
    const {groups}=await this.destinations(session,{room:data.room,mode:data.mode});
    const group=String(data.group||'');
    if(group&&!groups.some(value=>value.id===group))throw failure('你没有访问这个分组的权限',403);
    if(!idCheck.test(data.room||''))throw failure('转发目标无效');
    const target=data.mode==='source'?session.target:null;
    const query=new URLSearchParams({room:data.room,group,name:item.name});
    session.upload={id:item.id,target,url:'/api/files/upload?'+query};
    path=root+key+'/'+item.id+'/upload';
   }else if(data.kind==='friend'&&friendKey.test(data.peer||'')){
    peer=data.peer;await service.friends.chat.context(peer);
   }else throw failure('转发目标无效');
   await this.assertAccount(session);

   const sourceURL=service.gatewayOrigin+root+key+'/'+item.id+'/';
   const response=await fetch(sourceURL+'original',{signal,redirect:'error'});
   const length=Number(response.headers.get('content-length'));
   if(!response.ok||!response.headers.has('content-length')||!Number.isSafeInteger(length)||length<0)
    throw failure('无法读取要转发的原文件',response.status>=400?response.status:502);
   if(path){
    const result=await fetch(service.gatewayOrigin+path,{method:'POST',duplex:'half',signal,redirect:'error',headers:{
     'X-Tongpin-Token':service.gatewayToken,'Content-Type':'application/octet-stream',...(length?{'Content-Length':String(length)}:{})},
     body:length?response.body:new Uint8Array()});
    const body=await result.json();
    if(!result.ok)throw failure(body.error||'转发未完成',result.status);
    return {ok:true};
   }

   const chat=service.friends.chat;
   const chunkCall=async(operation,args)=>{
    await this.assertAccount(session);
    if(signal.aborted||friendSource!==service.friends.source)throw failure('转发已取消',409);
    return chat.action({operation,peer,...args});
   };
   const start=await chunkCall('fileStart',{size:length,name:item.name,signal});
   uploaded=chat.uploads.get(start.id);
   const buffer=Buffer.allocUnsafe(CHUNK);
   let used=0,index=0;
   for await(const data of response.body){
    let offset=0;
    while(offset<data.length){
     const count=Math.min(CHUNK-used,data.length-offset);
     buffer.set(data.subarray(offset,offset+count),used);
     used+=count;offset+=count;
     if(used===CHUNK){
      await chunkCall('fileChunk',{id:start.id,index:index++,bytes:buffer.toString('base64')});
      used=0;
     }
    }
   }
   if(used)await chunkCall('fileChunk',{id:start.id,index,bytes:buffer.subarray(0,used).toString('base64')});
   const previews={};
   if(item.image&&start.previews)for(const kind of ['thumb','image']){
    try{
     const preview=await fetch(sourceURL+'preview/'+kind,{signal,redirect:'error'});
     if(preview.ok&&preview.headers.get('content-type')==='image/jpeg'&&Number(preview.headers.get('content-length'))<=previewLimits[kind])
      previews[kind]=Buffer.from(await preview.arrayBuffer()).toString('base64');
     else await preview.body?.cancel();
    }catch{}
   }
   await chunkCall('fileFinish',{id:start.id,previews});
   uploaded=null;
   return {ok:true};
  }finally{
   controller.abort();
   session.upload=null;
   if(uploaded)await this.service.friends.chat.cancel(uploaded.id,uploaded);
  }
 }

 async upload(req,res,session,item){
  const upload=session.upload;
  if(req.method!=='POST'||req.headers['x-tongpin-token']!==this.service.gatewayToken||upload?.id!==item.id)
   throw failure('无权访问此预览',403);
  const {target}=upload;
  req.url=upload.url;
  return this.service.gatewayFiles(req,res,{target,cookie:target?session.cookie:session.localCookie});
 }

 close(){for(const session of this.sessions.values())session.abort.abort();this.sessions.clear()}
}
