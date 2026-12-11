const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const validID=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const open=row=>['ringing','accepted'].includes(row.status);
const ringTime=45000,connectionGrace=50000,historyTime=30000;

export class FriendCalls{
 constructor(directory){this.d=directory;this.rows=new Map()}
 sweep(now){
  for(const [id,row] of this.rows){
   if(row.status==='ringing'&&row.expires<=now)this.finish(row,'missed',now);
   if(row.status==='accepted'&&(now-row.senderSeen>connectionGrace||now-row.receiverSeen>connectionGrace))this.finish(row,'ended',now);
   if(!open(row)&&row.updated+historyTime<=now)this.rows.delete(id);
  }
 }
 finish(row,status,now){row.status=status;row.updated=now;row.offer=null;row.answer=null}
 list(key,now){
  return [...this.rows.values()].filter(row=>row.sender===key||row.receiver===key).sort((a,b)=>Number(open(b))-Number(open(a))||b.updated-a.updated).slice(0,8).map(row=>{
   const incoming=row.receiver===key,peer=incoming?row.sender:row.receiver,signal=incoming?row.offer:row.answer;
   if(row.status==='accepted')row[incoming?'receiverSeen':'senderSeen']=now;
   return{id:row.id,key:peer,incoming,status:row.status,expires:row.expires,updated:row.updated,
    name:this.d.db.prepare('SELECT name FROM profiles WHERE key=?').get(peer)?.name||'声栖朋友',
    invite:row.invite,accepted:row.accepted,signal:signal&&now-signal.at<120000?signal:null};
  });
 }
 action(key,action,data,now,proof){
  this.sweep(now);
  if(action==='call-list')return{callVersion:1,calls:this.list(key,now)};
  if(!validID(data.id))fail(400,'通话请求无效');
  if(action==='call-start'){
   if(typeof data.key!=='string'||data.key===key||!this.d.roomRequests.friends(key,data.key))fail(403,'只能呼叫已经确认的好友');
   this.d.roomRequests.profile(key,now);this.d.roomRequests.profile(data.key,now);
   if(this.rows.size>=512)fail(429,'通话联络服务繁忙，请稍后重试');
   const rows=[...this.rows.values()];
   if(rows.some(row=>open(row)&&[row.sender,row.receiver].some(id=>id===key||id===data.key)))fail(409,'你或对方已有正在进行的通话');
   if(rows.filter(row=>row.sender===key&&row.created>now-30000).length>=4)fail(429,'呼叫过于频繁，请稍后再试');
   if(this.rows.has(data.id))fail(409,'通话请求已使用');
   this.rows.set(data.id,{id:data.id,sender:key,receiver:data.key,status:'ringing',created:now,updated:now,expires:now+ringTime,invite:proof});
  }else{
   const row=this.rows.get(data.id);
   if(!row||![row.sender,row.receiver].includes(key)||!this.d.roomRequests.friends(row.sender,row.receiver))fail(404,'这次好友通话已结束');
   const peer=row.sender===key?row.receiver:row.sender;
   if(action==='call-end'){
    if(open(row))this.finish(row,'ended',now);
   }else if(action==='call-reply'){
    if(row.status!=='ringing'||key!==row.receiver||data.key!==peer||typeof data.accept!=='boolean')fail(403,'只有被呼叫的好友可以接听或拒绝');
    if(data.accept){row.status='accepted';row.accepted=proof;row.updated=now;row.senderSeen=row.receiverSeen=now}
    else this.finish(row,'declined',now);
   }else if(action==='call-signal'){
    const expected=key===row.sender?'offer':'answer';
    if(row.status!=='accepted'||data.key!==peer||data.type!==expected)fail(403,'尚未接听或信令身份不匹配');
    if(typeof data.sdp!=='string'||data.sdp.length>24000||!data.sdp.startsWith('v=0')||!/\r?\nm=audio /i.test(data.sdp)||/\r?\nm=(?!audio )/i.test(data.sdp))fail(400,'通话信令只接受音频描述');
    if(row[expected]&&row[expected].data.sdp!==data.sdp)fail(409,'通话信令已发出');
    row[expected]??=proof;row.updated=now;
   }else fail(400,'未知好友通话操作');
  }
  return{callVersion:1,calls:this.list(key,now)};
 }
 remove(a,b,now=Date.now()){for(const row of this.rows.values())if(open(row)&&[row.sender,row.receiver].includes(a)&&[row.sender,row.receiver].includes(b))this.finish(row,'ended',now)}
}
