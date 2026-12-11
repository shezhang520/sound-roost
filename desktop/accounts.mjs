import {rememberLocalAccount} from './local-accounts.mjs';
import {IdentityVault} from './identity.mjs';
const cookieOf=headers=>String(Array.isArray(headers['set-cookie'])?headers['set-cookie'][0]:headers['set-cookie']||'').split(';')[0];
const failure=(error,status=400,code)=>({status,headers:{},body:Buffer.from(JSON.stringify({error,code}))});
function inboxFromFeed(service,pathname,result,account,target,recipient,requestURL){
 if(service.dedicated||result.status!==200||!recipient||!['/api/room/state','/api/room/chat-feed'].includes(pathname))return;
 const payload=JSON.parse(result.body);
 const events=payload.events?.filter(event=>event.type==='message'||event.type==='message-update'&&event.data?.data?.recalled)||[];
 if(!events.length)return;
 const roomId=new URL(requestURL,'http://127.0.0.1').searchParams.get('room');
 const room=target
  ? service.db.prepare('SELECT room_name name,room_code code FROM saved_channels WHERE user_id=? AND server_fp=? AND room_code=?').get(account,target.fp,target.code)
  : service.db.prepare('SELECT code,name FROM rooms WHERE id=?').get(roomId);
 if(!room)return;
 for(const event of events){
  if(event.room_id&&event.room_id!==roomId)continue;
  if(event.type==='message-update')service.inbox.forgetMention(account,target?.fp||'',room.code,event.data.id);
  else service.inbox.mention(account,target?.fp||'',room.code,room.name,recipient,event);
 }
}
export function setupAccounts(service){service.identities=new IdentityVault(service.root,service.dataDir);service.remoteOwners={};service.remoteAuth=null}
export async function localUser(service){
 const reply=await service.core('GET','/api/auth/me',null,service.jars.get('local')||'');
 const user=(await reply.json()).user;
 if(user?.id.startsWith('online-'))return null;
 return user;
}
function reusableRemoteAuth(service,target,local){
 const auth=service.remoteAuth;
 return auth?.fp===target.fp&&auth.local===local.id&&auth.until>Date.now()&&
  auth.user.name===local.name&&(auth.user.avatar||'')===(local.avatar||'')?auth.user:null;
}
export function checkKnownRemoteSession(service,target,local){
 if(!local||target.transport==='tunnel'||target.fp===service.fp||service.remoteOwners[target.fp]!==local.id||reusableRemoteAuth(service,target,local))return null;
 const cookie=service.jars.get(target.fp);
 if(!cookie)return null;
 // The pinned agent checks the peer certificate before sending the cookie.
 const result=service.remoteRequest(target,'/api/auth/me',{cookie}).then(response=>({response}),error=>({error}));
 return {target,local:local.id,cookie,result};
}
export async function ensureRemote(service,local,force=false,checkedSession=null){
 const target=service.target;if(!target)return local;
 if(!local)throw Object.assign(Error('请先登录这台电脑上的声栖账号'),{status:401});
 const verify=()=>{if(service.target!==target)throw Object.assign(Error('频道连接已切换'),{status:409,code:'CHANNEL_SWITCHED'})};
 const cached=!force&&reusableRemoteAuth(service,target,local);
 if(cached)return cached;
 const pending=service.identityConnecting;
 if(pending?.target===target&&pending.local===local.id){await pending.promise;verify();return ensureRemote(service,local,false)}
 const operation=(async()=>{
  const storedCookie=service.jars.get(target.fp);
  let remote,details;
  if(storedCookie){
   let current;
   if(checkedSession?.target===target&&checkedSession.local===local.id&&checkedSession.cookie===storedCookie){
    const {response,error}=await checkedSession.result;
    verify();
    if(service.jars.get(target.fp)===storedCookie){
     if(error)throw error;
     current=response;
    }
   }
   const cookie=service.jars.get(target.fp);
   if(!current&&cookie)current=await service.remoteRequest(target,'/api/auth/me',{cookie});
   try{details=JSON.parse(current?.body);remote=details.user}catch{}
  }
  verify();
  const known=service.remoteOwners[target.fp]===local.id||(!local.id.startsWith('online-')&&!service.remoteOwners[target.fp]&&remote?.email===local.email);
  const identity=service.identities.identity(local.id);
  if(!force&&remote&&known&&remote.name===local.name&&(remote.avatar||'')===(local.avatar||'')&&(details.identityKeys===undefined||details.identityKeys.includes(identity.publicKey))){service.remoteOwners[target.fp]=local.id;service.remoteAuth={fp:target.fp,local:local.id,user:remote,until:Date.now()+30000};return remote}
  const request=(pathname,body)=>service.remoteRequest(target,pathname,{method:'POST',cookie:known?service.jars.get(target.fp)||'':'',body:Buffer.from(JSON.stringify(body))});
  const response=await request('/api/auth/identity/challenge',{publicKey:identity.publicKey,code:target.code});let data;try{data=JSON.parse(response.body)}catch{}
  verify();
  if(response.status!==200||!data?.challenge)throw Object.assign(Error(response.status===404||response.status===401?'房主软件需要升级到 0.8 才能自动使用你的本机账号，请让房主升级后重试':data?.error||'自动身份连接暂时失败，请重试'),{status:response.status===401?409:response.status,code:'IDENTITY_CONNECT_FAILED'});
  const challenge=JSON.parse(data.challenge);if(challenge.audience!==target.fp||challenge.publicKey!==identity.publicKey||challenge.code!==target.code||challenge.expires<Date.now()||challenge.expires>Date.now()+120000)throw Error('服务器身份挑战不匹配');
  const signature=service.identities.sign(identity,JSON.stringify([data.challenge,local.name,local.avatar||'']));
  const accepted=await request('/api/auth/identity',{publicKey:identity.publicKey,code:target.code,nonce:challenge.nonce,name:local.name,avatar:local.avatar||'',signature,link:!!(known&&remote)});const result=JSON.parse(accepted.body);if(accepted.status!==200)throw Object.assign(Error(result.error||'身份连接失败'),{status:accepted.status});
  verify();
  const cookie=cookieOf(accepted.headers);if(cookie)service.jars.set(target.fp,cookie);service.remoteOwners[target.fp]=local.id;service.saveLogin();service.remoteAuth={fp:target.fp,local:local.id,user:result.user,until:Date.now()+30000};service.broadcastPresence?.();return result.user;
 })();const job={target,local:local.id,promise:operation};service.identityConnecting=job;try{return await operation}finally{if(service.identityConnecting===job)service.identityConnecting=null}
}
export async function gatewayAPI(req,raw){
 const pathname=req.url.split('?')[0],auth=pathname.startsWith('/api/auth/');
 if(auth&&this.updateLogin?.vault.readError){const snapshot=this.updateLogin.take(this.version);if(this.updateLogin.vault.readError)return failure(this.updateLogin.vault.readError.message,503,'LOCAL_VAULT_UNAVAILABLE');if(snapshot)this.restoreLoginSnapshot(snapshot);}
 if(auth&&this.vault.readError){const saved=this.vault.read();if(this.vault.readError)return failure(this.vault.readError.message,503,'LOCAL_VAULT_UNAVAILABLE');if(saved){this.remember=true;this.jars=new Map(Object.entries(saved.jars||{}));this.remoteOwners=saved.remoteOwners||{}}}
 const localCookie=()=>this.jars.get('local')||'';
 const remember=result=>{const cookie=cookieOf(result.headers);if(cookie){this.jars.set('local',cookie);this.saveLogin()}return result};
 const localCall=async (hostMapping,p2pLineId)=>{const reply=await this.core(req.method,req.url,raw,localCookie(),'127.0.0.1',false,{hostMapping,p2pLineId});return remember({status:reply.status,headers:Object.fromEntries(reply.headers),body:Buffer.from(await reply.arrayBuffer())})};
 if(auth){
  let result=await localCall();if(pathname==='/api/auth/logout'&&result.status===200)this.friends?.chat.reset();
  if(result.status!==200)return result;
  const value=JSON.parse(result.body);
  if(value.user?.id.startsWith('online-')){
   value.user=null;
   result.body=Buffer.from(JSON.stringify(value));
  }
  if(pathname==='/api/auth/logout'){if(this.target)try{await this.remoteRequest(this.target,'/api/auth/logout',{method:'POST',body:Buffer.from('{}'),cookie:this.jars.get(this.target.fp)||''})}catch{}this.remoteAuth=null;return result}
  if(value.user&&!this.dedicated&&['/api/auth/login','/api/auth/register','/api/auth/me'].includes(pathname))rememberLocalAccount(this,value.user.id);
  if(value.user&&this.target){const previous=this.remoteAuth?.local===value.user.id&&this.remoteAuth?.fp===this.target.fp?this.remoteAuth.user:null;try{const remote=await ensureRemote(this,value.user,['/api/auth/avatar','/api/auth/name'].includes(pathname));value.user={...value.user,id:remote.id,localId:value.user.id};result.body=Buffer.from(JSON.stringify(value))}catch(error){if(previous)value.user={...value.user,id:previous.id,localId:value.user.id};if(['/api/auth/name','/api/auth/avatar'].includes(pathname))this.remoteAuth=null;if(pathname!=='/api/auth/me')value.connectionNotice=error.message;result.body=Buffer.from(JSON.stringify(value))}}
  return result;
 }
 const local=await localUser(this);if(!local)return failure('请先登录这台电脑上的声栖账号',401,'LOGIN_REQUIRED');
 if(!this.target){
  if(req.method==='POST'&&pathname==='/api/rooms'){
   let body;try{body=JSON.parse(raw)}catch{}
   if(!this.dedicated&&body?.network_mode==='portmap'&&Object.hasOwn(body,'hostMapping'))return this.roomPorts.create(body.hostMapping,localCall);
   if(!this.dedicated&&body?.network_mode==='p2p'){
    const line=this.p2pEntry.line(body.p2pLineId);
    if(!line)return failure('请先保存并选择一条 P2P 线路',400,'P2P_LINE_REQUIRED');
    await this.prepareP2PLine(line);
    return localCall(undefined,line.id);
   }
  }
  if(!this.dedicated&&req.method==='POST'&&/^\/api\/room\/(?:enter|resume|pause|delete)$/.test(pathname)){
   let room;try{room=JSON.parse(raw)?.room}catch{}
   if(typeof room==='string'&&this.roomPorts.config(room))return this.roomPorts.action(pathname.split('/').at(-1),room,local.id,localCall);
  }
  const result=await localCall();
  try{inboxFromFeed(this,pathname,result,local.id,null,local.id,req.url)}catch{}
  if(!this.dedicated)try{this.localChannelChat.observe(result,req.url,null,local.id,'local')}catch{}
  if(!this.dedicated&&pathname==='/api/room/membership/leave'&&result.status===200){
   const room=this.db.prepare('SELECT code,name FROM rooms WHERE id=?').get(JSON.parse(raw).room);
   if(room)this.inbox.departure(local.id,'',room.code,room.name,'left');
  }
  if(result.status===200&&req.method==='POST'&&['/api/rooms','/api/room/enter','/api/room/resume'].includes(pathname))await this.startHost();return result;
 }
 const target=this.target;
 if(pathname==='/api/room/leave'&&req.method==='POST'&&this.leaveWhileSwitching(target,local.id,raw))
  return {status:200,headers:{},body:Buffer.from('{"ok":true}')};
 await ensureRemote(this,local);
 if(this.target!==target)return failure('频道连接已切换',409,'CHANNEL_SWITCHED');
 const perform=()=>this.remoteRequest(target,req.url,{method:req.method,body:req.method==='POST'?raw:null,cookie:this.jars.get(target.fp)||'',...(pathname==='/api/watch-select'?{timeout:120000}:{})});let result=await perform();
 if(result.status===401&&this.target===target){this.remoteAuth=null;await ensureRemote(this,local);if(this.target===target)result=await perform()}
 if(this.target!==target)return failure('频道连接已切换',409,'CHANNEL_SWITCHED');
 if(this.target===target&&['/api/room/enter','/api/room/state','/api/room/leave','/api/room/membership/leave'].includes(pathname)){
  const location=new URL(req.url,'https://tongpin.local');let body;
  if(req.method==='POST')try{body=JSON.parse(raw)}catch{}
  const room=body?.room||location.searchParams.get('room'),peer=body?.peer||location.searchParams.get('peer'),presence=this.channelPresence;
  if(result.status===200&&room&&peer&&(pathname==='/api/room/enter'||pathname==='/api/room/state'))this.channelPresence={target,local:local.id,room,peer,at:Date.now()};
  else if(presence?.target===target&&presence.room===room&&(pathname==='/api/room/membership/leave'&&result.status===200||presence.peer===peer&&(pathname==='/api/room/leave'&&result.status===200||pathname==='/api/room/state'&&[403,409,410].includes(result.status))))this.channelPresence=null;
 }
 if(this.target===target&&this.savedChannels){
  if(pathname==='/api/rooms/join'&&result.status===200)this.savedChannels.rememberMembership(target,local,JSON.parse(result.body).room);
  if(pathname==='/api/room/state'&&result.status===403&&JSON.parse(result.body).code==='PEER_KICKED')
   this.savedChannels.forgetMembership(local.id,target.fp,target.code,'removed');
  if(pathname==='/api/room/activity'&&result.status===410&&JSON.parse(result.body).code==='ROOM_MEMBERSHIP_REMOVED'){
   const code=new URL(req.url,'https://tongpin.local').searchParams.get('code');
   this.savedChannels.forgetMembership(local.id,target.fp,code,'removed');
  }
  if(pathname==='/api/room/membership/leave'&&result.status===200)this.savedChannels.forgetMembership(local.id,target.fp,target.code,'left');
  try{inboxFromFeed(this,pathname,result,local.id,target,this.remoteAuth?.user?.id,req.url)}catch{}
  try{this.localChannelChat.observe(result,req.url,pathname==='/api/room/enter'?JSON.parse(raw):null,local.id,target.fp)}catch{}
 }
 return result;
}
