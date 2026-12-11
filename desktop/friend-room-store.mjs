// Friend approvals are distinct from bearer invitation codes. No entrance is published
// in presence; only the intended, confirmed friend can fetch an approved entrance.
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const validID=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
export class FriendRoomStore{
 constructor(directory){this.d=directory;this.db=directory.db;this.db.exec('CREATE TABLE IF NOT EXISTS friend_room_requests(id TEXT PRIMARY KEY,kind TEXT NOT NULL,sender TEXT NOT NULL,receiver TEXT NOT NULL,room_key TEXT NOT NULL,room_name TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,proof TEXT);CREATE INDEX IF NOT EXISTS friend_room_sender ON friend_room_requests(sender);CREATE INDEX IF NOT EXISTS friend_room_receiver ON friend_room_requests(receiver)')}
 friends(a,b){return this.db.prepare("SELECT 1 FROM contacts WHERE state='accepted' AND ((sender=? AND receiver=?) OR (sender=? AND receiver=?))").get(a,b,b,a)}
 profile(key,now){const row=this.db.prepare('SELECT * FROM profiles WHERE key=?').get(key);if(!row||row.seen<now-75000)fail(409,'好友当前不在线，请稍后重试');return{...row,presence:row.presence?JSON.parse(row.presence):null}}
 room(key,roomKey,now){const p=this.profile(key,now);if(!p.presence?.roomKey||p.presence.roomKey!==roomKey)fail(409,'好友已经离开或更换房间，请刷新后重新申请');return p.presence}
 sweep(now=Date.now()){this.db.prepare("UPDATE friend_room_requests SET status='expired',proof=NULL WHERE expires<? AND status IN ('pending','accepted')").run(now);this.db.prepare('DELETE FROM friend_room_requests WHERE expires<?').run(now-86400000)}
 list(key,now){this.sweep(now);return this.db.prepare('SELECT * FROM friend_room_requests WHERE sender=? OR receiver=? ORDER BY created DESC LIMIT 60').all(key,key).filter(r=>this.friends(r.sender,r.receiver)).map(r=>{const other=r.sender===key?r.receiver:r.sender;return{id:r.id,kind:r.kind,key:other,name:this.db.prepare('SELECT name FROM profiles WHERE key=?').get(other)?.name||'同频朋友',direction:r.sender===key?'outgoing':'incoming',roomName:r.room_name,status:r.status,created:r.created,expires:r.expires,...(r.proof?{proof:JSON.parse(r.proof)}:{})}})}
 removeFriend(a,b){this.db.prepare('DELETE FROM friend_room_requests WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)').run(a,b,b,a)}
 action(key,action,data,now,envelope){this.sweep(now);const db=this.db;
  if(['room-request','room-invite'].includes(action)){
   if(!validID(data.id)||typeof data.key!=='string'||!this.friends(key,data.key))fail(403,'只能向已确认的好友发送房间申请或邀请');
   this.profile(key,now);this.profile(data.key,now);const kind=action==='room-request'?'request':'invite',host=kind==='request'?data.key:key,p=this.room(host,data.roomKey,now);
   const existing=db.prepare("SELECT id FROM friend_room_requests WHERE sender=? AND receiver=? AND kind=? AND room_key=? AND status='pending' AND expires>?").get(key,data.key,kind,data.roomKey,now);if(existing)return{id:existing.id};
   if(db.prepare("SELECT COUNT(*) n FROM friend_room_requests WHERE sender=? AND created>?").get(key,now-60000).n>=12)fail(429,'房间邀请太频繁，请稍后再试');
   if(kind==='invite'&&(typeof data.invite!=='string'||!/^TP[123]-/.test(data.invite)||data.invite.length>700))fail(400,'房间入口无效');
   try{db.prepare('INSERT INTO friend_room_requests VALUES(?,?,?,?,?,?,?,?,?,?)').run(data.id,kind,key,data.key,data.roomKey,String(p.name||'好友的房间').slice(0,40),'pending',now,now+180000,JSON.stringify(envelope))}catch(e){if(e.code?.includes('SQLITE_CONSTRAINT'))fail(409,'申请编号已使用');throw e}return{id:data.id};
  }
  const r=validID(data.id)&&db.prepare('SELECT * FROM friend_room_requests WHERE id=?').get(data.id);if(!r||![r.sender,r.receiver].includes(key)||!this.friends(r.sender,r.receiver))fail(404,'这条房间申请已不存在');
  if(action==='room-dismiss'){db.prepare("UPDATE friend_room_requests SET status='cancelled',proof=NULL WHERE id=?").run(r.id);return{ok:true}}
  if(r.expires<now||['declined','cancelled','consumed','expired'].includes(r.status))fail(409,'这条申请已结束，请重新发送');
  if(action==='room-reply'){
   if(r.receiver!==key||data.key!==r.sender||r.status!=='pending')fail(403,'只有收到申请的好友可以处理');
   if(data.accept===true){this.room(r.kind==='request'?r.receiver:r.sender,r.room_key,now);if(r.kind==='request'&&(data.roomKey!==r.room_key||typeof data.invite!=='string'||!/^TP[123]-/.test(data.invite)||data.invite.length>700))fail(400,'房间入口已变更，请重新申请')}
   db.prepare('UPDATE friend_room_requests SET status=?,proof=? WHERE id=?').run(data.accept===true?'accepted':'declined',data.accept===true?(r.kind==='request'?JSON.stringify(envelope):r.proof):null,r.id);return{ok:true};
  }
  const guest=r.kind==='request'?r.sender:r.receiver;
  if(key!==guest||r.status!=='accepted')fail(403,'请先等待好友同意');
  if(action==='room-entry'){this.room(r.kind==='request'?r.receiver:r.sender,r.room_key,now);return{entry:{id:r.id,kind:r.kind,host:r.kind==='request'?r.receiver:r.sender,roomKey:r.room_key,expires:r.expires,proof:JSON.parse(r.proof)}}}
  if(action==='room-finish'){db.prepare("UPDATE friend_room_requests SET status='consumed',proof=NULL WHERE id=?").run(r.id);return{ok:true}}
  fail(400,'房间联络操作无效');
 }
}
