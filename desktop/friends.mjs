import {FriendChat} from './friend-chat.mjs';import {chatIdentity,verifyChatKey} from './friend-chat-crypto.mjs';
import {activityName,activityStatus} from './activity-preference.mjs';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';import path from 'node:path';import {randomBytes,randomUUID,createHash} from 'node:crypto';import {friendCode,friendKey,parseDirectory,signedValue,verifyEnvelope} from './friend-protocol.mjs';import {localUser} from './accounts.mjs';
export class Friends{
 get source(){return this.onlineSource||this.manualSource}
 set source(value){this.manualSource=value}
 activityChanged(){
  if(this.activityTimer||!this.source||this.closed)return;
  this.activityTimer=setTimeout(()=>{
   this.activityTimer=null;
   if(this.closed)return;
   const before=this.job?.promise||Promise.resolve();
   void before.then(()=>this.closed?null:this.state({refresh:true})).catch(()=>{});
  },450);
  this.activityTimer.unref();
 }
 setOnlineSource(source){
  const previous=this.onlineSource;
  if(!previous&&!source||previous&&source&&['address','port','fp','transport'].every(k=>previous[k]===source[k]))return;
  this.onlineSource=source;this.chat.reset();this.directoryAgent?.destroy();this.directoryAgent=null;this.cache=null;this.job=null;this.presence=null;
 }
 constructor(service,agent){this.s=service;this.chat=new FriendChat(this);this.agent=agent;this.file=path.join(service.dataDir,'friend-directory.json');try{this.source=parseDirectory(JSON.parse(readFileSync(this.file,'utf8')).code)}catch{}this.presence=null;this.cache=null;this.closed=false;this.timer=setInterval(()=>{if(!this.closed&&this.source)void this.state({refresh:true}).catch(()=>{})},20000);this.timer.unref()}
 async configure({code}={}){const source=code?parseDirectory(code):null,temporary=this.file+'.tmp';writeFileSync(temporary,JSON.stringify({code:String(code||'')}));renameSync(temporary,this.file);this.chat.reset();this.directoryAgent?.destroy();this.directoryAgent=null;this.source=source;this.cache=null;this.job=null;return this.state({refresh:true})}
 async context(){const user=await localUser(this.s);if(!user)throw Error('请先登录本机声栖账号');const identity=this.s.identities.identity(user.id);this.s.db.prepare('INSERT OR IGNORE INTO login_identities(public_key,user_id,created) VALUES(?,?,?)').run(identity.publicKey,user.id,Date.now());return{user,identity}}
 async request(action,data,identitySnapshot,sourceSnapshot=this.source){
  if(!sourceSnapshot)throw Error('尚未配置好友联络服务；双方需填写同一个 TD1- 连接码');
  const identity=identitySnapshot||(await this.context()).identity;
  const envelope={publicKey:identity.publicKey,nonce:randomBytes(24).toString('hex'),at:Date.now(),action,data};
  envelope.signature=this.s.identities.sign(identity,signedValue(envelope));
  if(sourceSnapshot!==this.source)throw Error('好友服务已更改，请重新打开聊天');
  if(!this.directoryAgent)this.directoryAgent=this.agent(sourceSnapshot.fp,sourceSnapshot);
  const result=await this.s.remoteRequest({...sourceSnapshot,agent:this.directoryAgent},'/v1',{
   method:'POST',body:Buffer.from(JSON.stringify(envelope)),timeout:8000
  });
  const value=JSON.parse(result.body);
  if(this.source!==sourceSnapshot)throw Error('好友服务已更改，请重新打开聊天');
  if(result.status!==200||value.protocol!=='tongpin-friends-v1')throw Error(value.error||'联络服务响应无效');
  for(const contact of value.contacts||[]){
   delete contact.activity;
   delete contact.status;
   if(contact.online){
    const proof=contact.proof;
    contact.online=proof?.publicKey===contact.key&&proof?.action==='heartbeat'&&verifyEnvelope(proof);
    if(contact.online){
     const status=activityStatus(proof.data.status);
     contact.status=status==='playing'?'online':status;
     contact.activity=status==='playing'?activityName(proof.data.activity):'';
     contact.name=String(proof.data.name||'声栖朋友').slice(0,24);
     contact.room=proof.data.presence?.roomKey?{
      name:String(proof.data.presence.name||'好友的房间').slice(0,40),roomKey:proof.data.presence.roomKey
     }:undefined;
    }else delete contact.room;
   }
   if(contact.chatKey&&!verifyChatKey(contact.key,contact.chatKey))delete contact.chatKey;
   delete contact.proof;
  }
  value.roomRequests=(value.roomRequests||[]).filter(row=>{
 if(!['pending','accepted'].includes(row.status))return true;
 const p=row.proof,me=identity.publicKey,other=row.key,expected=row.status==='accepted'&&row.kind==='request'?(row.direction==='incoming'?me:other):(row.direction==='outgoing'?me:other),recipient=row.status==='accepted'&&row.kind==='request'?(row.direction==='incoming'?other:me):(row.direction==='outgoing'?other:me);
 return p?.publicKey===expected&&p.data.id===row.id&&p.data.key===recipient&&p.action===(row.status==='accepted'&&row.kind==='request'?'room-reply':row.kind==='invite'?'room-invite':'room-request')&&verifyEnvelope(p,240000)&&row.expires>Date.now();
 }).map(({proof,...row})=>row);return value}
 async state({refresh=false}={}){
  const {user,identity}=await this.context(),source=this.source;
  if(source&&(refresh||this.cache?.user!==user.id||Date.now()-(this.cache?.at||0)>12000)){
   if(!this.job||this.job.user!==user.id||this.job.source!==source){
    const job={user:user.id,source};this.job=job;
    job.promise=(async()=>{try{
     let presence=null;if(this.cache?.result.roomActions===1&&this.presence?.account===user.id&&this.activePresence(user))presence=await this.roomPresence(user);
     const {name:activity,status='playing'}=this.s.activityPreference||{};
     const result=await this.request('heartbeat',{name:user.name,presence,chatKey:chatIdentity(this.s.identities,user.id).bundle,
      ...(status==='playing'?(activity?{activity}:{}):{status})},identity,source);
     if(this.source===source&&this.job===job){
      this.cache={user:user.id,at:Date.now(),result,error:''};
      if(result.accountProfiles===1&&this.s.mainConnectionInfo?.().source)void this.shareAccountEmail(user,identity,source);
     }
    }catch(e){if(this.source===source&&this.job===job)this.cache={user:user.id,at:Date.now(),result:this.cache?.user===user.id?this.cache.result:{contacts:[]},error:e.message};}
    finally{if(this.job===job)this.job=null}})();
   }
   await this.job?.promise;
  }
  const cache=this.cache?.user===user.id?this.cache:null,result=cache?.result||{},error=source?cache?.error||'':'';
  return{roomActions:result.roomActions||0,roomRequests:error?[]:result.roomRequests||[],uid:source?result.uid||'':'',shortIDs:!!result.shortIDs,chatVersion:result.chatVersion||0,chatPreviews:result.chatPreviews===1,callVersion:result.callVersion||0,code:friendCode(identity.publicKey),configured:!!source,source:source?source.address+':'+source.port:'',contacts:(result.contacts||[]).map(c=>error?{...c,online:false,room:undefined,activity:'',status:undefined}:c),error,checked:cache?.at||0};
 }
 async shareAccountEmail(user,identity,source){
  const email=user.email,mode='offline';
  if(this.closed||!email||this.emailJob)return;
  if(this.sentEmail?.source===source&&this.sentEmail.user===user.id&&this.sentEmail.email===email&&this.sentEmail.mode===mode&&Date.now()-this.sentEmail.at<300000)return;
  this.emailJob=true;
  try{
   await this.request('profile-email',{email,mode},identity,source);
   this.sentEmail={source,user:user.id,email,mode,at:Date.now()};
  }catch{}finally{this.emailJob=false}
 }
 async profile({key}={}){friendCode(key);const result=await this.request('profile',{key});return result.profile}
 async action({action,code,key}={}){if(!['request','accept','remove'].includes(action))throw Error('好友操作无效');const{user}=await this.context(),result=await this.request(action,/^[1-9]\d{8}$/.test(String(code||'').trim())?{uid:String(code).trim()}:{key:code?friendKey(code):key});this.cache={user:user.id,at:Date.now(),result};return this.state()}
 async callAction({action='list',id,key,accept,type,sdp}={}){
  if(!['list','start','reply','signal','end'].includes(action))throw Error('好友通话操作无效');
  const source=this.source,{user,identity}=await this.context();
  if(this.callSource!==source||this.callUser!==user.id){this.callSource=source;this.callUser=user.id;this.callProofs=new Map()}
  const me=identity.publicKey;
  const payload=action==='start'?{id:randomUUID(),key}:action==='reply'?{id,key,accept:accept===true}:action==='signal'?{id,key,type,sdp}:action==='end'?{id}:{};
  const value=await this.request('call-'+action,payload,identity,source);
  if(value.callVersion!==1||!Array.isArray(value.calls))throw Error('请将好友主服务升级到声栖 1.9');
  const calls=[];
  const verify=(proof,operation,who,to,row)=>proof?.action===operation&&proof.publicKey===who&&proof.data?.id===row.id&&proof.data.key===to&&verifyEnvelope(proof,240000);
  for(const row of value.calls.slice(0,8)){
   if(!['ringing','accepted','missed','declined','ended'].includes(row.status)||!/^[-a-f0-9]{36}$/.test(row.id))continue;
   try{friendCode(row.key)}catch{continue}
   const actor=row.incoming?row.key:me,recipient=row.incoming?me:row.key,cacheKey=row.id+':'+actor+':'+recipient;
   const invite=verify(row.invite,'call-start',actor,recipient,row);
   const accepted=row.accepted?.data?.accept===true&&verify(row.accepted,'call-reply',recipient,actor,row);
   if(row.status==='ringing'&&!invite||row.status==='accepted'&&!(invite&&accepted)&&!this.callProofs.has(cacheKey))continue;
   if(invite&&accepted)this.callProofs.set(cacheKey,true);
   const signal=row.signal?.data;
   const validSignal=row.status==='accepted'&&verify(row.signal,'call-signal',row.key,me,row)&&signal.type===(row.incoming?'offer':'answer')&&typeof signal.sdp==='string'&&signal.sdp.length<=24000;
   calls.push({id:row.id,key:row.key,incoming:!!row.incoming,status:row.status,expires:row.expires,name:String(row.name||'声栖朋友').slice(0,24),signal:validSignal?{type:signal.type,sdp:signal.sdp}:null});
  }
  while(this.callProofs.size>32)this.callProofs.delete(this.callProofs.keys().next().value);
  return{calls,id:payload.id};
 }
 activePresence(user){
  if(!this.presence)return false;
  if(!this.s.target)return !!this.s.db.prepare('SELECT 1 FROM peers WHERE room_id=? AND user_id=? AND seen>?').get(this.presence.room,user.id,Date.now()-65000);
  if(this.s.remoteAuth?.local!==user.id)return false;
  const live=this.s.channelPresence;
  if(live?.target===this.s.target&&live.local===user.id&&live.room===this.presence.room&&Date.now()-live.at<15000)return true;
  return [...this.s.proxyClients].some(ws=>ws.readyState===1&&new URL(ws.mediaRoute?.url||'/',this.s.gatewayOrigin).searchParams.get('room')===this.presence.room);
 }
 async setPresence(data){const{user}=await this.context();if(!data?.room){if(this.presence){this.presence=null;this.cache=null}return{ok:true}}this.presence={...data,account:user.id,at:Date.now()};return{ok:true}}
 async roomPresence(user){if(this.presence?.account!==user.id||!this.activePresence(user))throw Error('请先进入要邀请朋友的房间');const fp=this.s.target?.fp||await this.s.identity();return{name:this.presence.name,mode:['lan','p2p','portmap'].includes(this.presence.mode)?this.presence.mode:'portmap',roomKey:createHash('sha256').update(fp+':'+this.presence.code).digest('hex')}}
 async roomAction({action,key,id,accept,lineId}={}){
  const{user}=await this.context();await this.state({refresh:true});if(this.cache?.result.roomActions!==1)throw Error('请将主服务器更新到 1.3.0，以使用好友房间申请和邀请');
  const data={};let operation;
  if(action==='request'||action==='invite'){
   const friend=this.cache.result.contacts.find(c=>c.key===key&&c.state==='accepted');if(!friend?.online)throw Error('好友当前不在线');data.id=randomUUID();data.key=key;
   if(action==='request'){if(!friend.room?.roomKey)throw Error('好友当前没有开放房间申请，请让好友升级客户端并进入房间');data.roomKey=friend.room.roomKey}
   else{const p=await this.roomPresence(user);data.roomKey=p.roomKey;data.invite=(await this.s.getInvite(this.presence.code,this.presence.mode==='lan'?'lan':'public',undefined,false,lineId)).inviteCode}
   operation='room-'+action;
  }else if(action==='reply'){
   const row=this.cache.result.roomRequests?.find(r=>r.id===id&&r.direction==='incoming');if(!row)throw Error('申请已不存在');data.id=id;data.key=row.key;data.accept=accept===true;operation='room-reply';
   if(data.accept&&row.kind==='request'){const p=await this.roomPresence(user);data.roomKey=p.roomKey;data.invite=(await this.s.getInvite(this.presence.code,this.presence.mode==='lan'?'lan':'public')).inviteCode}
  }else if(action==='dismiss'){data.id=id;operation='room-dismiss'}else throw Error('房间联络操作无效');
  const result=await this.request(operation,data);this.cache={user:user.id,at:Date.now(),result};return{...await this.state(),requestId:result.id||id};
 }
 async join({id}={}){
  const{identity,user}=await this.context(),result=await this.request('room-entry',{id}),entry=result.entry,proof=entry?.proof;
  if(!entry||entry.id!==id||entry.expires<Date.now()||proof?.publicKey!==entry.host||!verifyEnvelope(proof,240000)||proof.data.id!==id||proof.data.roomKey!==entry.roomKey||!(entry.kind==='request'?proof.action==='room-reply'&&proof.data.accept===true&&proof.data.key===identity.publicKey:proof.action==='room-invite'&&proof.data.key===identity.publicKey))throw Error('房间邀请校验失败，请重新申请');
  const info=await this.s.connect(proof.data.invite);try{const done=await this.request('room-finish',{id});this.cache={user:user.id,at:Date.now(),result:done}}catch{}return info;
 }
 async close(){this.closed=true;clearInterval(this.timer);clearTimeout(this.activityTimer);await this.chat.close();if(this.source)try{await this.request('offline',{})}catch{}this.directoryAgent?.destroy();this.directoryAgent=null}
}
