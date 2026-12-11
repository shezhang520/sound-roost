import {randomUUID} from 'node:crypto';
import {localUser} from './accounts.mjs';
const expiredTunnel='临时 P2P 地址已失效或暂时无法解析，请用房主的新邀请码更新；原频道和备注会保留';
export class SavedChannels {
 constructor(service,{parse,encode,agent}){Object.assign(this,{service,parse,encode,agent});this.cache=new Map();this.jobs=new Map();this.agents=new Set();this.legacyInbox=new Map();this.closed=false;}
 async user(){const user=await localUser(this.service);if(!user)throw Error('请先登录，再保存或连接频道');return user}
 rows(user){return this.service.db.prepare('SELECT * FROM saved_channels WHERE user_id=? ORDER BY created DESC,id').all(user.id)}
 describe(row){const status=this.cache.get(row.id)||{state:row.last_state==='deleted'?'deleted':'checking',latency:null,checked:0};return{id:row.id,code:row.room_code,membership:!!row.membership,name:row.room_name,note:row.note,created:row.created,...status}}
 async list({refresh=false}={}){const user=await this.user();if(refresh)await this.refreshNow(user);else this.refresh(user);return{channels:this.rows(user).map(r=>this.describe(r))}}
 async save({code,scope='public',name,local=false}={}){const user=await this.user(),entry=await this.service.getInvite(String(code),scope,undefined,local===true),target=this.parse(entry.inviteCode),db=this.service.db,now=Date.now();db.prepare('INSERT INTO saved_channels(id,user_id,server_fp,room_code,invite,room_name,created,updated) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id,server_fp,room_code) DO UPDATE SET invite=excluded.invite,room_name=excluded.room_name,updated=excluded.updated,last_state=\'unknown\'').run(randomUUID(),user.id,target.fp,target.code,entry.inviteCode,String(name||'保存的频道').trim().slice(0,40),now,now);const row=db.prepare('SELECT * FROM saved_channels WHERE user_id=? AND server_fp=? AND room_code=?').get(user.id,target.fp,target.code);this.cache.delete(row.id);return{channel:this.describe(row),...await this.list()}}
 async update({id,note,invite}={}){const user=await this.user(),row=this.get(user,id),target=invite?this.parse(invite):null;if(target&&(target.fp!==row.server_fp||target.code!==row.room_code))throw Error('新邀请码必须属于原来的同一个频道');const value=target?this.encode(target):row.invite;this.service.db.prepare('UPDATE saved_channels SET note=?,invite=?,updated=? WHERE id=? AND user_id=?').run(String(note??row.note).trim().slice(0,100),value,Date.now(),row.id,user.id);if(target){this.cache.delete(row.id);this.service.db.prepare("UPDATE saved_channels SET last_state='unknown' WHERE id=?").run(row.id)}return this.list()}
 get(user,id){const row=this.service.db.prepare('SELECT * FROM saved_channels WHERE id=? AND user_id=?').get(String(id),user.id);if(!row)throw Error('这个频道没有保存在当前账号中');return row}
 async remove({id}={}){const user=await this.user();this.get(user,id);this.service.db.prepare('DELETE FROM saved_channels WHERE id=? AND user_id=?').run(id,user.id);this.cache.delete(id);this.legacyInbox.delete(id);this.service.inbox.forgetRoster(id);return this.list()}
 rememberMembership(target,user,room){
  if(!room?.code||room.code!==target.code)return;
  const now=Date.now();
  this.service.db.prepare(`INSERT INTO saved_channels(id,user_id,server_fp,room_code,invite,room_name,created,updated,membership)
   VALUES(?,?,?,?,?,?,?,?,1) ON CONFLICT(user_id,server_fp,room_code) DO UPDATE SET
   membership=1,invite=excluded.invite,room_name=excluded.room_name,updated=excluded.updated,last_state='unknown'`).run(randomUUID(),user.id,target.fp,room.code,this.encode(target),String(room.name).slice(0,40),now,now);
 }
 forgetMembership(user,fp,code,reason){
  const row=this.service.db.prepare('DELETE FROM saved_channels WHERE user_id=? AND server_fp=? AND room_code=? RETURNING id,room_name,membership').get(user,fp,code);
  if(!row)return;
  this.cache.delete(row.id);
  this.legacyInbox.delete(row.id);
  this.service.inbox.forgetRoster(row.id);
  if(reason&&(row.membership||reason==='left'))
   this.service.inbox.departure(user,fp,code,row.room_name,reason,{id:row.id});
 }
 async membershipRequest(target,user,route,body,reuseAgent,timeout=5000){
  const s=this.service,local=target.fp===await s.identity();
  const cookie=s.jars.get(local?'local':target.fp);
  if(!cookie||!local&&s.remoteOwners[target.fp]!==user) return null;
  if(local){
   const response=await s.core(body?'POST':'GET',route,body?JSON.stringify(body):null,cookie);
   return{status:response.status,value:await response.json()};
  }
  if(reuseAgent){
   const response=await s.remoteRequest({...target,agent:reuseAgent},route,{method:body?'POST':'GET',body:body?Buffer.from(JSON.stringify(body)):null,cookie,timeout});
   return {status:response.status,value:JSON.parse(response.body)};
  }
  let agent;
  try{
   agent=this.agent(target.fp,target);this.agents.add(agent);
   const response=await s.remoteRequest({...target,agent},route,{method:body?'POST':'GET',body:body?Buffer.from(JSON.stringify(body)):null,cookie,timeout});
   return{status:response.status,value:JSON.parse(response.body)};
  }finally{if(agent){this.agents.delete(agent);agent.destroy()}}
 }
 async manageMembership({id,action}={}){
  if(!['leave','read'].includes(action))throw Error('频道成员操作无效');
  const user=await this.user(),row=this.get(user,id),target=this.parse(row.invite),route='/api/room/activity?code='+encodeURIComponent(target.code);
  const service=this.service,canRemoveLocally=action==='leave'&&target.fp!==await service.identity();
  const disconnect=()=>{if(service.target?.fp===target.fp&&service.target?.code===target.code)service.local()};
  const removeLocally=async()=>{
   this.forgetMembership(user.id,target.fp,target.code);
   disconnect();
   return {...await this.list(),localOnly:true};
  };
  const state=this.cache.get(row.id)?.state;
  if(canRemoveLocally&&['offline','endpoint_changed'].includes(state))return removeLocally();
  const request=(endpoint,body)=>this.membershipRequest(target,user.id,endpoint,body,null,action==='leave'?1800:5000);
  let initial;
  try{initial=await request(route);}catch(error){if(canRemoveLocally)return removeLocally();throw error;}
  if(initial?.value?.code==='ROOM_MEMBERSHIP_REMOVED'){this.forgetMembership(user.id,target.fp,target.code,'removed');if(canRemoveLocally)disconnect();return this.list()}
  if(canRemoveLocally&&(!initial||[408,502,503,504].includes(initial.status)||initial.value?.code==='CHANNEL_PORT_REQUIRED'))return removeLocally();
  if(!initial||initial.status!==200)throw Error(initial?.status===404?'请将频道所在的客户端或服务器升级到声栖 1.9。':'无法确认频道成员身份，请连接此频道后重试。');
  let result;
  try{result=await request(action==='leave'?'/api/room/membership/leave':'/api/room/mark-read',{room:initial.value.room.id});}
  catch(error){if(canRemoveLocally)return removeLocally();throw error;}
  if(canRemoveLocally&&[408,502,503,504].includes(result?.status))return removeLocally();
  if(result?.status!==200)throw Error(result?.value?.error||'无法更新频道成员状态');
  if(action==='leave'){this.forgetMembership(user.id,target.fp,target.code,'left');if(canRemoveLocally)disconnect();}
  else if(this.cache.has(row.id))this.cache.get(row.id).unread=0;
  return this.list();
 }
 learn(target,user){
  if(!user)return;
  const invite=this.encode(target);
  const updated=this.service.db.prepare("UPDATE saved_channels SET invite=?,updated=?,last_state='unknown' WHERE user_id=? AND server_fp=? AND room_code=? AND invite<>? RETURNING id")
   .all(invite,Date.now(),user.id,target.fp,target.code,invite);
  for(const row of updated)this.cache.delete(row.id);
 }
 prepareEntry(target,user){
  const service=this.service;
  if(!user||target.transport==='tunnel'||target.fp===service.fp||service.remoteOwners[target.fp]!==user.id)return null;
  const cookie=service.jars.get(target.fp);
  if(!cookie)return null;
  // Read ahead while the pinned connection checks the server and the saved session.
  const query=new URLSearchParams({code:target.code});
  const read=route=>service.remoteRequest(target,route+'?'+query,{cookie,timeout:2000})
   .then(response=>response.status===200?JSON.parse(response.body):null);
  const result=Promise.all([read('/api/room/activity'),read('/api/config')]).then(([membership,config])=>{
   if(membership?.room?.code===target.code&&typeof membership.room.id==='string'&&typeof config?.transport==='string')
    return {room:membership.room,config};
  }).catch(()=>undefined);
  return {cookie,result};
 }
 async connect({id,fresh=false}={}){
  const user=await this.user(),row=this.get(user,id);
  try{
   if(row.server_fp===await this.service.identity()){
    this.service.local();
    const own=this.service.db.prepare('SELECT id FROM rooms WHERE code=?').get(row.room_code);
    if(!this.service.roomPorts.config(own?.id))await this.service.startHost();
    return {...this.service.info(),code:row.room_code};
   }
   return await this.service.connect(row.invite,{reuseCurrent:fresh!==true,prepareSaved:!!row.membership&&fresh!==true});
  }catch(error){
   if(this.closed||error.code==='CHANNEL_SWITCHED')throw error;
   void this.queueProbe(row);
   const status=this.cache.get(row.id);
   if(error.code==='ENOTFOUND'&&this.parse(row.invite).transport==='tunnel')throw Error(expiredTunnel);
   if(status?.state==='endpoint_changed'&&Date.now()-status.checked<20000)throw Error(status.message);
   throw error;
  }
 }
 queueProbe(row){if(this.jobs.has(row.id))return this.jobs.get(row.id);const job=this.probe(row);this.jobs.set(row.id,job);void job.catch(()=>{}).finally(()=>this.jobs.delete(row.id));return job}
 async refreshNow(user){if(this.forcing)return this.forcing;this.forcing=(async()=>{const remaining=this.rows(user);while(remaining.length&&!this.closed){const batch=remaining.splice(0,Math.max(1,4-this.jobs.size));if(this.jobs.size>=4)await Promise.race([...this.jobs.values()]);await Promise.allSettled(batch.map(row=>this.queueProbe(row)))}})();try{await this.forcing}finally{this.forcing=null}}
 refresh(user){if(this.closed)return;const slots=4-this.jobs.size;if(slots<=0)return;const now=Date.now();const due=this.rows(user).filter(row=>{const status=this.cache.get(row.id);return !this.jobs.has(row.id)&&now-(status?.checked||0)>(status?.state==='endpoint_changed'?20000:9000)}).sort((a,b)=>(this.cache.get(a.id)?.checked||0)-(this.cache.get(b.id)?.checked||0));for(const row of due.slice(0,slots))void this.queueProbe(row).catch(()=>{})}

 async probe(row){let agent;try{const target=this.parse(row.invite);if(target.fp===await this.service.identity()){const own=this.service.db.prepare('SELECT id FROM rooms WHERE code=?').get(target.code),mapping=this.service.roomPorts.config(own?.id);const port=mapping?.port||(this.service.hostServer?this.service.port:0);if(port){target.address='127.0.0.1';target.port=port;delete target.transport}}target.agent=agent=this.agent(target.fp,target);this.agents.add(agent);const began=performance.now(),response=await this.service.remoteRequest(target,'/room-status?code='+encodeURIComponent(target.code),{timeout:6000});let value;try{value=JSON.parse(response.body)}catch{}if(response.status!==200||value?.protocol!=='tongpin-room-status-v1'||value.code!==target.code)throw Object.assign(Error('无法读取频道状态'),{unsupported:response.status===404&&value?.code!=='CHANNEL_PORT_REQUIRED'});const state=value.state;if(!['online','paused','deleted','restricted','endpoint_changed'].includes(state))throw Error('频道状态无效');
 const original=this.parse(row.invite);
 if(row.membership&&state==='deleted'){
  if(!this.closed&&this.isCurrent(row))this.forgetMembership(row.user_id,row.server_fp,row.room_code,'deleted');
  return;
 }
 const local=target.fp===await this.service.identity();
 const activity=new URLSearchParams({code:row.room_code});
 if(!local){
  activity.set('inbox','1');
  const previous=this.cache.get(row.id)?.mentionsChecked;
  if(previous)activity.set('mentionsSince',String(previous-30000));
 }
 const membership=(state==='online'||state==='paused')?await this.membershipRequest(original,row.user_id,'/api/room/activity?'+activity,undefined,agent).catch(()=>null):null;
 if(!this.closed&&membership?.value?.code==='ROOM_MEMBERSHIP_REMOVED'){
  if(this.isCurrent(row))this.forgetMembership(row.user_id,row.server_fp,row.room_code,'removed');
  return;
 }
 const unread=membership?.status===200?Math.min(100,Math.max(0,Number(membership.value.unread)||0)):0;
 const messages={online:'在线',paused:'频道已停止',deleted:'频道服务器已被房主删除',restricted:'此频道仅限局域网',endpoint_changed:'频道已更换端口，请使用该频道最新的邀请码'};
 const mentionsChecked=membership?.status===200&&state==='online'?membership.value.mentionsChecked:this.cache.get(row.id)?.mentionsChecked;
 const status={state,unread,checked:Date.now(),mentionsChecked,latency:state==='online'?(response.latency??Math.round(performance.now()-began)):null,online:membership?.value?.room?.online??value.online,memberCount:membership?.value?.room?.memberCount,maxMembers:value.maxMembers??0,message:messages[state]};
 if(!this.isCurrent(row))return;
 this.cache.set(row.id,status);
 this.service.db.prepare('UPDATE saved_channels SET last_state=?,room_name=? WHERE id=?').run(state,value.name||row.room_name,row.id);
 if(!local&&row.membership&&membership?.status===200){
  const data=membership.value,channel={...row,room_name:value.name||row.room_name};
  this.collectNotices(channel,data);
  if(!data.inboxAccount&&state==='online')await this.collectLegacyNotices(original,channel,data.room,data.unread).catch(()=>{});
 }
 }catch(error){if(this.isCurrent(row)){this.cache.set(row.id,{state:row.last_state==='deleted'?'deleted':error.code==='ENOTFOUND'&&this.parse(row.invite).transport==='tunnel'?'endpoint_changed':error.unsupported?'unknown':'offline',checked:Date.now(),latency:null,message:row.last_state==='deleted'?'频道服务器已被房主删除':error.code==='ENOTFOUND'&&this.parse(row.invite).transport==='tunnel'?expiredTunnel:'暂时无法连接，可能离线或入口变更'})}}finally{if(agent){this.agents.delete(agent);agent.destroy()}}}
 isCurrent(row){return !this.closed&&!!this.service.db.prepare('SELECT 1 FROM saved_channels WHERE id=? AND invite=?').get(row.id,row.invite)}
 collectNotices(row,value){
  const inbox=this.service.inbox;
  for(const notice of Array.isArray(value.departureNotices)?value.departureNotices.slice(0,50):[]){
   if(!Number.isSafeInteger(notice.id)||notice.id<1||!['leave','remove'].includes(notice.action))continue;
   inbox.departure(row.user_id,row.server_fp,row.room_code,row.room_name,notice.action==='leave'?'member-left':'member-removed',
    {id:notice.id,at:notice.at,name:notice.name});
  }
  for(const message of Array.isArray(value.mentionNotices)?value.mentionNotices.slice(0,50):[])
   inbox.mention(row.user_id,row.server_fp,row.room_code,row.room_name,value.inboxAccount,message);
 }
 async collectLegacyNotices(target,row,channel,unread){
  const room=channel.id,now=Date.now();
  const progress=this.legacyInbox.get(row.id)||{messagesAt:0,rosterAt:0,memberCount:null,offset:0};
  this.legacyInbox.set(row.id,progress);
  const request=route=>this.membershipRequest(target,row.user_id,route).then(result=>result?.status===200?result.value:null);
  if(channel.memberCount<=100&&(now-progress.rosterAt>=120000||progress.memberCount!==channel.memberCount)){
   progress.rosterAt=now;progress.memberCount=channel.memberCount;
   const roster=await request('/api/room/members?'+new URLSearchParams({room})).catch(()=>null);
   if(!this.isCurrent(row))return;
   if(roster?.next===null&&Array.isArray(roster.members)&&roster.members.length===roster.total)
    this.service.inbox.observeRoster(row,roster.members);
  }
  if(!(unread>0)||now-progress.messagesAt<24000)return;
  progress.messagesAt=now;
  const account=this.service.remoteAuth?.fp===target.fp&&this.service.remoteAuth.local===row.user_id
   ? this.service.remoteAuth.user : (await request('/api/auth/me'))?.user;
  if(!account||!this.isCurrent(row))return;
  const groups=await request('/api/room/groups?'+new URLSearchParams({room})).catch(()=>null);
  const readable=groups?.groups?.filter(group=>group.kind==='text'&&group.allowed&&group.count>0)??[{id:'',count:30}];
  const offset=progress.offset%Math.max(1,readable.length);
  progress.offset=offset+4;
  for(const group of readable.slice(offset,offset+4)){
   if(!this.isCurrent(row))return;
   const page=await request('/api/room/history?'+new URLSearchParams({room,group:group.id,limit:String(Math.min(35,group.count))})).catch(()=>null);
   if(!page||!this.isCurrent(row))continue;
   for(const message of page.messages||[])if(message.created>=row.created)
    this.service.inbox.mention(row.user_id,row.server_fp,row.room_code,row.room_name,account.id,{...message,group_id:group.id});
  }
 }
 close(){this.closed=true;for(const agent of this.agents)agent.destroy();this.agents.clear()}
}
