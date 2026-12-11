import {noLinks} from './storage-location.mjs';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';import path from 'node:path';
import {CHUNK,previewLimits,previewOverhead,verifyMessage} from './friend-chat-crypto.mjs';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})},uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v),day=86400000;
export class FriendChatStore{
 constructor(directory){this.d=directory;this.db=directory.db;this.root=noLinks(directory.dataDir,path.join(directory.dataDir,'chat-files'));this.queues=new Map();this.closed=false;this.instance=randomUUID();this.revision=0;
  this.db.exec(`CREATE TABLE IF NOT EXISTS direct_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,sender TEXT NOT NULL,receiver TEXT NOT NULL,client_id TEXT NOT NULL,packet TEXT NOT NULL,created INTEGER NOT NULL,recalled INTEGER NOT NULL DEFAULT 0,UNIQUE(sender,client_id));
  CREATE INDEX IF NOT EXISTS dm_pair ON direct_messages(sender,receiver,id);CREATE INDEX IF NOT EXISTS dm_unread ON direct_messages(receiver,sender,id);
  CREATE TABLE IF NOT EXISTS direct_reads(owner TEXT NOT NULL,peer TEXT NOT NULL,seen INTEGER NOT NULL DEFAULT 0,hidden INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,peer));
  CREATE TABLE IF NOT EXISTS direct_files(id TEXT PRIMARY KEY,sender TEXT NOT NULL,receiver TEXT NOT NULL,size INTEGER NOT NULL,next INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,expires INTEGER,permanent INTEGER NOT NULL DEFAULT 0,removed TEXT,complete INTEGER NOT NULL DEFAULT 0,message_id INTEGER);CREATE INDEX IF NOT EXISTS df_message ON direct_files(message_id);CREATE INDEX IF NOT EXISTS df_pending ON direct_files(sender,complete,expires);`);
  this.db.exec(`CREATE TABLE IF NOT EXISTS direct_previews(file_id TEXT NOT NULL,kind TEXT NOT NULL,size INTEGER NOT NULL,next INTEGER NOT NULL DEFAULT 0,complete INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL,PRIMARY KEY(file_id,kind));
   CREATE INDEX IF NOT EXISTS dp_expires ON direct_previews(expires);`);
  this.ready=fs.mkdir(this.root,{recursive:true,mode:0o700});
 }
 accepted(key,peer){if(this.db.prepare('SELECT 1 FROM removed_profiles WHERE key IN (?,?)').get(key,peer))fail('Friend identity is no longer available',403);if(typeof peer!=='string'||!this.db.prepare("SELECT 1 FROM contacts WHERE state='accepted' AND ((sender=? AND receiver=?) OR (sender=? AND receiver=?))").get(key,peer,peer,key))fail('仅已确认的好友可以私聊',403)}
 filePath(id){if(!uuid(id))fail('文件编号无效');return noLinks(this.root,path.join(this.root,id+'.bin'))}
 summaries(key){return this.db.prepare("SELECT sender peer,COUNT(*) unread,MAX(m.id) latestUnread FROM direct_messages m LEFT JOIN direct_reads r ON r.owner=? AND r.peer=m.sender WHERE m.receiver=? AND m.id>COALESCE(r.seen,0) AND m.id>COALESCE(r.hidden,0) AND m.recalled=0 GROUP BY sender").all(key,key)}
 async sweep(){
  await this.ready;
  const now=Date.now();
  for(const row of this.db.prepare('SELECT id FROM direct_files WHERE removed IS NULL AND expires<?').all(now))if(!this.queues.has(row.id))await this.remove(row,'expired');
  for(const row of this.db.prepare('SELECT file_id,kind FROM direct_previews WHERE expires<=?').all(now))if(!this.queues.has(row.file_id))await this.removePreview(row.file_id,row.kind);
 }
 previewPath(id,kind){return noLinks(this.root,path.join(this.root,id+'.'+kind+'.bin'))}
 async removePreview(id,kind){
  await fs.unlink(this.previewPath(id,kind)).catch(error=>{if(error.code!=='ENOENT')throw error});
  this.db.prepare('DELETE FROM direct_previews WHERE file_id=? AND kind=?').run(id,kind);
 }
 async remove(row,reason){
  return this.exclusive(row.id,async()=>{
   this.db.prepare('UPDATE direct_files SET removed=? WHERE id=?').run(reason,row.id);
   await fs.unlink(this.filePath(row.id)).catch(e=>{if(e.code!=='ENOENT')throw e});
   for(const {kind} of this.db.prepare('SELECT kind FROM direct_previews WHERE file_id=?').all(row.id))await this.removePreview(row.id,kind);
  });
 }
 file(key,peer,id){this.accepted(key,peer);const row=this.db.prepare('SELECT * FROM direct_files WHERE id=? AND ((sender=? AND receiver=?) OR (sender=? AND receiver=?))').get(id,key,peer,peer,key);if(!row)fail('文件不存在',404);return row}
 wire(row){return{...row,packet:row.recalled?null:JSON.parse(row.packet),files:this.db.prepare('SELECT id,expires,permanent,removed,complete FROM direct_files WHERE message_id=?').all(row.id)}}
 async exclusive(id,fn){const prior=this.queues.get(id)||Promise.resolve(),job=prior.catch(()=>{}).then(fn);this.queues.set(id,job);try{return await job}finally{if(this.queues.get(id)===job)this.queues.delete(id)}}
 async preview(key,action,data,now){
  const {id,kind}=data,peer=data.peer;
  if(!uuid(id)||!Object.hasOwn(previewLimits,kind))fail('附件预览格式无效');
  const reading=action==='chat-preview-info'||action==='chat-preview-get';
  const work=async()=>{
   const parent=this.file(key,peer,id);
   if(!parent.complete||parent.removed||!parent.permanent&&parent.expires<=now||reading&&!parent.message_id)fail('文件已过期或不可用',410);
   if(!reading&&parent.sender!==key)fail('只有发送者可以生成预览',403);
   const file=this.previewPath(id,kind),row=this.db.prepare('SELECT * FROM direct_previews WHERE file_id=? AND kind=?').get(id,kind);
   if(action==='chat-preview-start'){
    const size=data.size;
    if(!Number.isSafeInteger(size)||size<=0||size>previewLimits[kind])fail('附件预览大小无效');
    if(row)fail('附件预览已存在',409);
    const space=await fs.statfs(this.root);
    if(space.bavail*space.bsize<64*1024**2+size)fail('主服务器存储空间不足',507);
    await fs.writeFile(file,Buffer.alloc(0),{flag:'wx',mode:0o600});
    try{this.db.prepare('INSERT INTO direct_previews(file_id,kind,size,expires) VALUES(?,?,?,?)').run(id,kind,size,now+900000);}
    catch(error){await fs.unlink(file);throw error;}
    return {ok:true};
   }
   if(!row||row.expires<=now||reading&&!row.complete)fail('附件预览尚未准备好',404);
   if(action==='chat-preview-info')return {size:row.size};
   if(action==='chat-preview-finish'){
    if(row.next!==Math.ceil(row.size/CHUNK))fail('预览尚未上传完成',409);
    this.db.prepare('UPDATE direct_previews SET complete=1,expires=? WHERE file_id=? AND kind=?').run(now+30*day,id,kind);
    return {ok:true};
   }
   if(!['chat-preview-get','chat-preview-chunk'].includes(action))fail('未知私聊操作');
   const index=data.index,length=Math.min(CHUNK,row.size-index*CHUNK)+previewOverhead;
   if(!Number.isSafeInteger(index)||index<0||index>=Math.ceil(row.size/CHUNK)||!reading&&(row.complete||index!==row.next||typeof data.bytes!=='string'||data.bytes.length>350000))fail('预览分块无效');
   const position=index*(CHUNK+previewOverhead),buffer=reading?Buffer.alloc(length):Buffer.from(data.bytes,'base64');
   if(buffer.length!==length)fail('预览分块长度无效');
   const handle=await fs.open(file,reading?'r':'r+');
   try{
    let offset=0;
    while(offset<length){
     const transferred=reading
      ? (await handle.read(buffer,offset,length-offset,position+offset)).bytesRead
      : (await handle.write(buffer,offset,length-offset,position+offset)).bytesWritten;
     if(!transferred)fail('预览分块不完整',410);
     offset+=transferred;
    }
   }finally{await handle.close();}
   if(reading)return {bytes:buffer.toString('base64')};
   this.db.prepare('UPDATE direct_previews SET next=next+1 WHERE file_id=? AND kind=?').run(id,kind);
   return {ok:true};
  };
  return reading?work():this.exclusive(id,work);
 }
 async action(key,action,data,now){await this.ready;const peer=data.peer;this.accepted(key,peer);
  if(action.startsWith('chat-preview-'))return this.preview(key,action,data,now);
  if(action==='chat-list'||action==='chat-files-list'){const etag=this.instance+':'+this.revision+':'+peer;if(action==='chat-list'&&!data.before&&data.etag===etag)return{unchanged:true,etag,now};const before=Number.isSafeInteger(data.before)&&data.before>0?data.before:Number.MAX_SAFE_INTEGER,hidden=action==='chat-files-list'?0:this.db.prepare('SELECT hidden FROM direct_reads WHERE owner=? AND peer=?').get(key,peer)?.hidden||0,rows=this.db.prepare("SELECT * FROM direct_messages WHERE ((sender=? AND receiver=?) OR (sender=? AND receiver=?)) AND id<? AND id>?"+(action==='chat-files-list'?" AND EXISTS(SELECT 1 FROM direct_files f WHERE f.message_id=direct_messages.id)":"")+" ORDER BY id DESC LIMIT 51").all(key,peer,peer,key,before,hidden);const watch=Array.isArray(data.watch)?data.watch.filter(v=>Number.isSafeInteger(v)&&v>hidden).slice(0,80):[],updates=watch.length?this.db.prepare('SELECT * FROM direct_messages WHERE ((sender=? AND receiver=?) OR (sender=? AND receiver=?)) AND id IN ('+watch.map(()=>'?').join(',')+')').all(key,peer,peer,key,...watch):[];return{etag,messages:rows.slice(0,50).reverse().map(r=>this.wire(r)),updates:updates.map(r=>this.wire(r)),hasMore:rows.length>50,now}}
  if(action==='chat-send'){const p=data.packet;if(!p||p.sender!==key||p.receiver!==peer||!uuid(p.clientId)||Buffer.byteLength(JSON.stringify(p))>24000||!Array.isArray(p.files)||p.files.length>1||!verifyMessage(p))fail('私聊消息校验失败',403);const prior=this.db.prepare('SELECT * FROM direct_messages WHERE sender=? AND client_id=?').get(key,p.clientId);if(prior){if(prior.packet!==JSON.stringify(p))fail('消息编号已使用',409);return{message:this.wire(prior),now}}
   if(this.db.prepare('SELECT COUNT(*) n FROM direct_messages WHERE sender=? AND created>?').get(key,now-60000).n>=120)fail('发送过于频繁，请稍后重试',429);
   for(const id of p.files){const f=this.file(key,peer,id);if(f.sender!==key||!f.complete||f.message_id||f.removed||f.expires<now)fail('附件尚未完成或已失效',409)}
   this.db.exec('BEGIN IMMEDIATE');let row;try{const id=Number(this.db.prepare('INSERT INTO direct_messages(sender,receiver,client_id,packet,created) VALUES(?,?,?,?,?)').run(key,peer,p.clientId,JSON.stringify(p),now).lastInsertRowid);for(const file of p.files)this.db.prepare('UPDATE direct_files SET message_id=?,expires=? WHERE id=?').run(id,now+7*day,file);row=this.db.prepare('SELECT * FROM direct_messages WHERE id=?').get(id);this.db.exec('COMMIT')}catch(e){this.db.exec('ROLLBACK');throw e}return{message:this.wire(row),now}}
  if(action==='chat-read'||action==='chat-clear'){const max=this.db.prepare('SELECT COALESCE(MAX(id),0) n FROM direct_messages WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)').get(key,peer,peer,key).n,through=action==='chat-clear'?max:Math.min(max,Number.isSafeInteger(data.through)?data.through:0);if(action==='chat-clear'&&data.confirmed!==true)fail('请确认仅清空自己的聊天记录');this.db.prepare('INSERT INTO direct_reads(owner,peer,seen,hidden) VALUES(?,?,?,?) ON CONFLICT(owner,peer) DO UPDATE SET seen=MAX(seen,excluded.seen),hidden=MAX(hidden,excluded.hidden)').run(key,peer,through,action==='chat-clear'?through:0);return{ok:true,through}}
  if(action==='chat-recall'){const row=this.db.prepare('SELECT * FROM direct_messages WHERE id=? AND sender=? AND receiver=?').get(data.id,key,peer);if(!row)fail('只能撤回自己发送的消息',403);if(now-row.created>180000)fail('已超过三分钟撤回期限',409);this.db.prepare("UPDATE direct_messages SET recalled=1,packet='{}' WHERE id=?").run(row.id);for(const f of this.db.prepare('SELECT id FROM direct_files WHERE message_id=?').all(row.id))await this.remove(f,'recalled');return{message:this.wire({...row,recalled:1}),now}}
  if(action==='chat-file-start'){if(!uuid(data.id)||!Number.isSafeInteger(data.size)||data.size<0||data.size>CHUNK*(2**32-1))fail('文件参数无效');if(this.db.prepare('SELECT COUNT(*) n FROM direct_files WHERE sender=? AND complete=0 AND removed IS NULL AND expires>?').get(key,now).n>=2)fail('请先完成或取消当前文件上传',429);const space=await fs.statfs(this.root);if(space.bavail*space.bsize<64*1024**2)fail('主服务器存储空间不足',507);await fs.writeFile(this.filePath(data.id),Buffer.alloc(0),{flag:'wx',mode:0o600});try{this.db.prepare('INSERT INTO direct_files(id,sender,receiver,size,created,expires) VALUES(?,?,?,?,?,?)').run(data.id,key,peer,data.size,now,now+900000)}catch(e){await fs.unlink(this.filePath(data.id));throw e}return{ok:true}}
  if(action==='chat-file-chunk')return this.exclusive(data.id,async()=>{const row=this.file(key,peer,data.id);if(row.sender!==key||row.complete||row.removed||row.expires<now)fail('上传已结束或已取消',409);const index=data.index,total=Math.ceil(row.size/CHUNK),length=Math.min(CHUNK,row.size-index*CHUNK)+16;if(!Number.isSafeInteger(index)||index<0||index>=total||index>row.next||typeof data.bytes!=='string'||data.bytes.length>350000)fail('文件分块无效');const bytes=Buffer.from(data.bytes,'base64');if(bytes.length!==length)fail('文件分块长度无效');if(index%32===0){const space=await fs.statfs(this.root);if(space.bavail*space.bsize<64*1024**2)fail('主服务器存储空间不足',507)}const file=await fs.open(this.filePath(row.id),'r+');try{if(index<row.next){const old=Buffer.alloc(length);await file.read(old,0,length,index*(CHUNK+16));if(!old.equals(bytes))fail('重复分块内容不一致',409)}else{let offset=0;while(offset<bytes.length){const r=await file.write(bytes,offset,bytes.length-offset,index*(CHUNK+16)+offset);offset+=r.bytesWritten}this.db.prepare('UPDATE direct_files SET next=next+1,expires=? WHERE id=?').run(now+900000,row.id)}}finally{await file.close()}return{ok:true,next:Math.max(index+1,row.next)}});
  if(action==='chat-file-finish'){const row=this.file(key,peer,data.id);if(row.sender!==key||row.removed||row.next!==Math.ceil(row.size/CHUNK))fail('文件尚未上传完成',409);this.db.prepare('UPDATE direct_files SET complete=1 WHERE id=?').run(row.id);return{ok:true}}
  if(action==='chat-file-message'){const row=this.file(key,peer,data.id);if(!row.message_id)fail('附件尚未发送',409);return{message:this.wire(this.db.prepare('SELECT * FROM direct_messages WHERE id=?').get(row.message_id))}}
  if(action==='chat-file-get'){const row=this.file(key,peer,data.id);if(!row.message_id||row.removed||!row.complete||!row.permanent&&row.expires<now)fail('文件已过期或不可用',410);const index=data.index;if(!Number.isSafeInteger(index)||index<0||index>=Math.ceil(row.size/CHUNK))fail('文件分块编号无效');const length=Math.min(CHUNK,row.size-index*CHUNK)+16,file=await fs.open(this.filePath(row.id),'r'),bytes=Buffer.alloc(length);try{const r=await file.read(bytes,0,length,index*(CHUNK+16));if(r.bytesRead!==length)fail('文件数据不完整',410)}finally{await file.close()}return{bytes:bytes.toString('base64')}}
  if(action==='chat-file-remove'||action==='chat-file-retention'){const row=this.file(key,peer,data.id);if(row.sender!==key)fail('只有发送者可以管理这个文件',403);if(action==='chat-file-remove'){await this.remove(row,row.message_id?'deleted':'cancelled')}else{if(row.removed||!row.message_id||typeof data.permanent!=='boolean')fail('文件已不可用',410);this.db.prepare('UPDATE direct_files SET permanent=?,expires=? WHERE id=?').run(data.permanent?1:0,data.permanent?null:now+7*day,row.id)}return{ok:true}}
  fail('未知私聊操作');
 }
 async close(){this.closed=true;await Promise.allSettled([...this.queues.values()])}
}
