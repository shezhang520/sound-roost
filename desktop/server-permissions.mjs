export const CAPABILITIES={musicRequest:'使用插件请求功能',robotManage:'管理机器人权限',roomEdit:'编辑频道资料',announcementManage:'管理频道公告',kick:'移出成员和机器人',moderate:'管理成员设备',moveMember:'移动成员到房间',historyClear:'清空聊天记录',fileManage:'管理他人附件',musicControl:'控制插件运行',musicConsole:'打开插件控制台',musicLogin:'配置插件私密信息'};
export const MEMBER_CAPABILITIES=['musicRequest','musicControl','musicConsole','musicLogin'];
const available=(role,key)=>role==='admin'||MEMBER_CAPABILITIES.includes(key);
const defaults=Object.fromEntries(['member','admin'].map(role=>[role,Object.fromEntries(Object.keys(CAPABILITIES).map(key=>[key,key==='musicRequest'||role==='admin'&&!['musicConsole','musicLogin'].includes(key)]))]));
const fail=(message,status=403)=>Object.assign(Error(message),{status});
export class ServerPermissions{
 constructor(c){this.c=c;this.s=c.service;this.s.db.exec('CREATE TABLE IF NOT EXISTS server_member_permissions(room_id TEXT NOT NULL,user_id TEXT NOT NULL,settings TEXT NOT NULL,PRIMARY KEY(room_id,user_id));');this.s.permissionPolicy=this}
 member(user,room){const r=this.s.db.prepare('SELECT m.role,r.owner,r.status FROM members m JOIN rooms r ON r.id=m.room_id WHERE m.user_id=? AND m.room_id=?').get(user,room);if(!r||this.c.access.banned(user,room))throw fail('成员已离开频道、频道已停止或访问被禁止');return r}
 effective(user,room){const r=this.member(user,room),owner=r.owner===user;let custom={};try{custom=JSON.parse(this.s.db.prepare('SELECT settings FROM server_member_permissions WHERE room_id=? AND user_id=?').get(room,user)?.settings||'{}')}catch{}return Object.fromEntries(Object.keys(CAPABILITIES).map(k=>[k,owner||available(r.role,k)&&(custom[k]??defaults[r.role]?.[k]??false)]))}
 require(user,room,key){if(this.member(user,room).status!=='active')throw fail('频道已停止',409);if(!this.effective(user,room)[key])throw fail('服务端未授予此权限：'+CAPABILITIES[key])}
 list(room){
  if(!this.s.db.prepare('SELECT 1 FROM rooms WHERE id=?').get(String(room)))throw fail('频道不存在',404);
  const members=this.s.db.prepare("SELECT u.id user_id,u.name,m.role,r.owner,(SELECT MAX(seen) FROM peers WHERE room_id=m.room_id AND user_id=m.user_id) seen FROM members m JOIN users u ON u.id=m.user_id JOIN rooms r ON r.id=m.room_id WHERE m.room_id=? AND m.role<>'robot' ORDER BY CASE WHEN r.owner=m.user_id THEN 0 WHEN m.role='admin' THEN 1 ELSE 2 END,u.name COLLATE NOCASE").all(room);
  return {capabilities:CAPABILITIES,memberCapabilities:MEMBER_CAPABILITIES,defaults,members:members.map(r=>{
   const banned=this.c.access.banned(r.user_id,room);
   return {...r,banned,role:r.owner===r.user_id?'owner':r.role,permissions:banned?Object.fromEntries(Object.keys(CAPABILITIES).map(k=>[k,false])):this.effective(r.user_id,room)};
  })};
 }
 save({room,user,role,permissions}={}){const r=this.s.db.prepare('SELECT m.role,r.owner FROM members m JOIN rooms r ON r.id=m.room_id WHERE m.room_id=? AND m.user_id=?').get(String(room),String(user));if(!r||r.role==='robot'||r.owner===user)throw fail('不能更改房主、机器人或不存在的成员',400);if(!['admin','member'].includes(role)||!permissions||typeof permissions!=='object'||Object.keys(permissions).some(k=>!Object.hasOwn(CAPABILITIES,k)||typeof permissions[k]!=='boolean'))throw fail('权限配置无效',400);const values=Object.fromEntries(Object.keys(CAPABILITIES).map(k=>[k,!!permissions[k]]));this.s.db.exec('BEGIN IMMEDIATE');try{this.s.db.prepare('UPDATE members SET role=? WHERE room_id=? AND user_id=?').run(role,room,user);this.s.db.prepare('INSERT INTO server_member_permissions VALUES(?,?,?) ON CONFLICT(room_id,user_id) DO UPDATE SET settings=excluded.settings').run(room,user,JSON.stringify(values));if(role!=='admin'||!values.moveMember)this.s.db.prepare('DELETE FROM channel_peer_moves WHERE actor=? AND peer_id IN (SELECT id FROM peers WHERE room_id=?)').run(user,room);this.s.db.exec('COMMIT')}catch(e){this.s.db.exec('ROLLBACK');throw e}this.c.access.audit('permissions',room,user,JSON.stringify({role,...values}));this.s.pruneRestrictedVoice(room);this.s.broadcastPresence();return this.list(room)}
}
