import {createHash,randomBytes} from 'node:crypto';

const deleted='server-deleted-user';
const keyHash=key=>createHash('sha256').update(key).digest('hex');

export class ServerAccounts {
 constructor(controller){
  this.controller=controller;
  this.service=controller.service;
  this.db=this.service.db;
  this.db.exec('CREATE TABLE IF NOT EXISTS server_removed_identities (key_hash TEXT PRIMARY KEY, removed INTEGER NOT NULL)');
  const blocked=this.db.prepare('SELECT 1 FROM server_removed_identities WHERE key_hash=?');
  this.service.identityBlocked=key=>!!blocked.get(keyHash(key));
 }
 list({search='',before=''}={}){
  const query=String(search).trim().slice(0,80),cursor=String(before).slice(0,100),now=Date.now();
  const users=this.db.prepare(`SELECT u.id,u.name,u.avatar,
   (SELECT COUNT(*) FROM members WHERE user_id=u.id) channel_count,
   EXISTS(SELECT 1 FROM peers WHERE user_id=u.id AND seen>?) online,
   EXISTS(SELECT 1 FROM rooms WHERE owner=u.id) owns_room
   FROM users u WHERE u.id<>? AND u.id<>? AND u.email NOT LIKE '%@robot.invalid'
   AND NOT EXISTS(SELECT 1 FROM room_robots WHERE user_id=u.id)
   AND u.id>? AND (instr(lower(u.name),lower(?))>0 OR instr(u.id,?)>0)
   ORDER BY u.id LIMIT 81`).all(now-65000,this.controller.ownerID,deleted,cursor,query,query);
  return {users:users.slice(0,80),next:users.length>80?users[79].id:null};
 }
 detail({user}={}){
  const row=this.db.prepare(`SELECT id,name FROM users WHERE id=? AND id<>? AND id<>? AND email NOT LIKE '%@robot.invalid'
   AND NOT EXISTS(SELECT 1 FROM room_robots WHERE user_id=users.id)`).get(String(user||''),this.controller.ownerID,deleted);
  if(!row)throw Error('该账号不存在或不能删除');
  const rooms=this.db.prepare('SELECT r.id,r.name,r.owner=? owner FROM rooms r WHERE r.owner=? OR EXISTS(SELECT 1 FROM members m WHERE m.room_id=r.id AND m.user_id=?) ORDER BY r.name,r.id').all(row.id,row.id,row.id);
  return {...row,rooms,canDelete:!rooms.some(room=>room.owner)};
 }
 async remove({user,confirmed}={}){
  if(confirmed!==true)throw Error('请确认删除服务器账号');
  const row=this.detail({user});
  if(!row.canDelete)throw Error('此账号仍是频道房主。请先在频道管理中处理这些频道。');
  const db=this.db,id=row.id,now=Date.now();
  const archives=db.prepare("SELECT DISTINCT room_id FROM events WHERE user_id=? AND type IN ('message','file-update','message-update')").all(id);
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare('INSERT OR IGNORE INTO users(id,email,name,salt,hash) VALUES(?,?,?,?,?)').run(deleted,randomBytes(20).toString('hex')+'@system.invalid','已删除的成员','disabled','disabled');
   for(const {public_key} of db.prepare('SELECT public_key FROM login_identities WHERE user_id=?').all(id)){
    db.prepare('INSERT OR IGNORE INTO server_removed_identities VALUES(?,?)').run(keyHash(public_key),now);
    db.prepare('DELETE FROM login_challenges WHERE public_key=?').run(public_key);
   }
   for(const table of ['sessions','peers','members','login_identities','room_blocks','server_bans','server_member_permissions','channel_group_reads','channel_group_access','announcement_reads','channel_task_checks','saved_channels'])db.prepare('DELETE FROM '+table+' WHERE user_id=?').run(id);
   db.prepare('DELETE FROM robot_library WHERE owner=?').run(id);
   db.prepare("DELETE FROM events WHERE user_id=? AND type='signal'").run(id);
   db.prepare('UPDATE events SET user_id=? WHERE user_id=?').run(deleted,id);
   db.prepare('UPDATE attachments SET user_id=? WHERE user_id=?').run(deleted,id);
   db.prepare('UPDATE channel_announcements SET author=? WHERE author=?').run(deleted,id);
   db.prepare('UPDATE channel_announcements SET editor=? WHERE editor=?').run(deleted,id);
   db.prepare('DELETE FROM users WHERE id=?').run(id);
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
  for(const ws of this.service.clients)if(ws.peer.user_id===id)ws.close(4003,'此服务器账号已被管理员删除');
  this.service.broadcastPresence();
  this.controller.access.audit('account-delete',null,id);
  let archived=true;
  for(const {room_id} of archives)if(!await this.service.files.rewriteChat(room_id))archived=false;
  return {ok:true,archived};
 }
}
