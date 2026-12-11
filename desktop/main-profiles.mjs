import {friendCode} from './friend-protocol.mjs';
// Management is only exposed through the authenticated local/administrative RPC.
export class MainProfiles{
 constructor(main){this.main=main;this.busy=false}
 directory(){const d=this.main.directory;if(!d)throw Error('请先启动主服务器，再管理已连接的人员资料');return d}
 list({search=''}={}){const d=this.directory(),query=String(search).trim().slice(0,80),rows=d.db.prepare("SELECT p.key,p.uid,p.name,p.seen,e.email,e.mode FROM profiles p LEFT JOIN profile_emails e ON e.key=p.key WHERE instr(p.name,?)>0 OR instr(p.uid,?)>0 OR instr(lower(e.email),lower(?))>0 ORDER BY p.seen DESC LIMIT 500").all(query,query,query);return{total:d.db.prepare('SELECT COUNT(*) n FROM profiles').get().n,profiles:rows.map(p=>({...p,online:p.seen>Date.now()-75000})),removed:d.db.prepare('SELECT key,removed FROM removed_profiles ORDER BY removed DESC LIMIT 500').all()}}
 detail({key}={}){friendCode(key);const d=this.directory(),p=d.db.prepare('SELECT p.key,p.uid,p.name,p.seen,e.email,e.mode FROM profiles p LEFT JOIN profile_emails e ON e.key=p.key WHERE p.key=?').get(key);if(!p)throw Error('此人员资料已不存在');return{...p,code:friendCode(key),online:p.seen>Date.now()-75000,contacts:d.db.prepare('SELECT COUNT(*) n FROM contacts WHERE sender=? OR receiver=?').get(key,key).n,passwordStored:false}}
 async remove({key,confirm}={}){friendCode(key);if(confirm!==true)throw Error('请确认移除人员资料');if(this.busy)throw Error('正在移除资料，请稍后');const d=this.directory();if(!d.db.prepare('SELECT 1 FROM profiles WHERE key=?').get(key))throw Error('此人员资料已不存在');this.busy=true;
  try{
   // Gate new requests before draining existing file operations, so a heartbeat
   // cannot immediately recreate a deleted identity or race an upload into disk.
   d.db.prepare('INSERT OR REPLACE INTO removed_profiles(key,removed) VALUES(?,?)').run(key,Date.now());
   await Promise.allSettled([...d.pending]);
   for(const f of d.db.prepare('SELECT * FROM direct_files WHERE sender=? OR receiver=?').all(key,key))await d.chat.exclusive(f.id,()=>d.chat.remove(f,'identity-removed'));
   d.db.exec('BEGIN IMMEDIATE');try{
    for(const table of ['contacts','direct_messages','direct_files','friend_room_requests'])d.db.prepare('DELETE FROM '+table+' WHERE sender=? OR receiver=?').run(key,key);
    d.db.prepare('DELETE FROM direct_reads WHERE owner=? OR peer=?').run(key,key);
    d.db.prepare('DELETE FROM nonces WHERE key LIKE ?').run(key+':%');
    d.db.prepare('DELETE FROM profiles WHERE key=?').run(key);d.db.exec('COMMIT');d.chat.revision++;
   }catch(e){d.db.exec('ROLLBACK');throw e}
   return{ok:true};
  }finally{this.busy=false}
 }
 restore({key}={}){friendCode(key);this.directory().db.prepare('DELETE FROM removed_profiles WHERE key=?').run(key);return{ok:true}}
}
