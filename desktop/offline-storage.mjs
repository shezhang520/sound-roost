import {lstat,readdir,rm} from 'node:fs/promises';
import path from 'node:path';
import {localUser} from './accounts.mjs';
import {noLinks} from './storage-location.mjs';
import {roomRemovalStatements} from '../lib/api.mjs';
import {offlineAccountId,prepareLocalAccounts,rememberLocalAccount,verifiedOfflineProfile} from './local-accounts.mjs';

const deleted='locally-deleted-user';

async function directoryBytes(directory){
 const entry=await lstat(directory).catch(()=>null);
 if(!entry||entry.isSymbolicLink())return 0;
 if(entry.isFile())return entry.size;
 if(!entry.isDirectory())return 0;
 let total=0;
 for(const name of await readdir(directory))total+=await directoryBytes(path.join(directory,name));
 return total;
}

export class OfflineStorage{
 constructor(service){this.service=service;this.db=service.db;this.removing=false;prepareLocalAccounts(service);}
 folders(id){
  const s=this.service;
  return [s.robots.folder(id),noLinks(s.dataDir,path.join(s.dataDir,'extension-data',id))];
 }
 async list(){
  const current=(await localUser(this.service))?.id;
  rememberLocalAccount(this.service,current);
  const users=this.db.prepare(`SELECT u.id,u.name,u.email,u.avatar,
   (SELECT COUNT(*) FROM rooms WHERE owner=u.id) rooms,
   (SELECT COALESCE(SUM(a.size),0) FROM attachments a JOIN rooms r ON r.id=a.room_id WHERE r.owner=u.id AND a.deleted=0 AND a.source_on_sender=0) attachmentBytes,
   (SELECT COALESCE(SUM(LENGTH(CAST(e.data AS BLOB))),0) FROM events e JOIN rooms r ON r.id=e.room_id WHERE r.owner=u.id) chatBytes
   FROM users u WHERE ${verifiedOfflineProfile} ORDER BY u.name COLLATE NOCASE,u.id`).all();
  const result=[];
  for(const user of users){
   if(!offlineAccountId.test(user.id))continue;
   let bytes=user.attachmentBytes+user.chatBytes+(this.service.localChannelChat.accountBytes(user.id)||0);
   try{for(const folder of this.folders(user.id))bytes+=await directoryBytes(folder);}catch{}
   result.push({id:user.id,name:user.name,email:user.email,avatar:user.avatar,rooms:user.rooms,bytes,active:user.id===current});
  }
  return{accounts:result};
 }
 async remove({id,confirmed,deleteRooms}={}){
  if(confirmed!==true||!offlineAccountId.test(id||''))throw Error('请确认要删除的离线账号');
  if(this.removing)throw Error('正在处理另一个账号，请稍候');
  this.removing=true;
  const s=this.service,db=this.db,stages=[];
  let committed=false;
  try{
   const current=(await localUser(s))?.id;
   if(current===id)throw Error('请先退出此账号或切换到另一个账号');
   const account=db.prepare(`SELECT u.id FROM users u WHERE u.id=? AND ${verifiedOfflineProfile}`).get(id);
   if(!account)throw Error('此账号没有在本机登录的记录，无法从这里删除');
   if([...s.clients].some(ws=>ws.peer?.user_id===id&&ws.readyState===1))throw Error('此账号仍在使用，请先断开');
   const rooms=db.prepare('SELECT id FROM rooms WHERE owner=?').all(id);
   if(rooms.length&&deleteRooms!==true)throw Error('请确认同时删除此账号创建的本机频道');
   const folders=this.folders(id);
   s.inbox.open();
   for(const room of rooms)stages.push(s.files.stageDelete(room.id));
   const prep=(sql,...args)=>s.adapter.prepare(sql).bind(...args);
   const hasAudioSettings=!!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='local_channel_audio'").get();
   s.adapter.batch([
    ...rooms.flatMap(room=>roomRemovalStatements(s.adapter,room.id)),
    ...['sessions','peers','members','saved_channels','login_identities','channel_group_reads','channel_group_access','announcement_reads','channel_task_checks']
     .map(table=>prep(`DELETE FROM ${table} WHERE user_id=?`,id)),
    ...(hasAudioSettings?[prep('DELETE FROM local_channel_audio WHERE user_id=?',id)]:[]),
    prep('DELETE FROM robot_library WHERE owner=?',id),
    prep('DELETE FROM desktop_inbox WHERE account=?',id),
    prep('DELETE FROM desktop_inbox_clear WHERE account=?',id),
    prep('DELETE FROM desktop_inbox_dismissed WHERE account=?',id),
    prep('DELETE FROM desktop_inbox_action_reads WHERE account=?',id),
    prep("INSERT OR IGNORE INTO users(id,email,name,salt,hash) VALUES(?,'locally-deleted-user@system.invalid','已删除的成员','disabled','disabled')",deleted),
    prep("DELETE FROM events WHERE user_id=? AND type='signal'",id),
    prep('UPDATE events SET user_id=? WHERE user_id=?',deleted,id),
    prep('UPDATE attachments SET user_id=? WHERE user_id=?',deleted,id),
    prep('UPDATE channel_announcements SET author=? WHERE author=?',deleted,id),
    prep('UPDATE channel_announcements SET editor=? WHERE editor=?',deleted,id),
    prep('DELETE FROM desktop_local_accounts WHERE user_id=?',id),
    prep('DELETE FROM users WHERE id=?',id),
   ]);
   committed=true;
   for(const live of s.robots.live.values())if(live.owner===id)await s.robots.stop(live);
   for(const stage of stages)s.files.finishDelete(stage.id,stage);
   s.broadcastPresence();
   const cleanup=await Promise.allSettled([
    ...folders.map(folder=>rm(folder,{recursive:true,force:true})),
    Promise.resolve().then(()=>s.localChannelChat.removeAccount(id)),
    Promise.resolve().then(()=>s.identities.remove(id)),
   ]);
   return{...await this.list(),removed:true,cleanupPending:cleanup.some(result=>result.status==='rejected')};
  }catch(error){
   if(!committed)for(const stage of stages.reverse())s.files.restoreDelete(stage);
   throw error;
  }finally{this.removing=false;}
 }
}
