import {existsSync} from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const streams=new Set(['/api/room/history','/api/room/chat-feed','/api/room/state','/api/room/enter','/api/room/history/clear']);
const previewLimit=48*1024*1024,previewAge=30*86400000,previewBytes=256*1024;
const previewPath=/^\/api\/files\/([a-f0-9-]{36})\/preview\/(thumb|image)$/;

export class LocalChannelChat{
 constructor(dataDir){this.path=path.join(dataDir,'local-channel-chat.sqlite');}
 open(create){
  if(this.db)return this.db;
  if(!create&&!existsSync(this.path))return null;
  const db=new DatabaseSync(this.path);
  try{
   db.exec(`PRAGMA auto_vacuum=INCREMENTAL; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS chat(account TEXT,server TEXT,room TEXT,room_group TEXT,id INTEGER,data TEXT,
      PRIMARY KEY(account,server,room,room_group,id));
    CREATE TABLE IF NOT EXISTS previews(account TEXT,server TEXT,id TEXT,kind TEXT,created INTEGER,relay_until INTEGER,bytes BLOB,
      PRIMARY KEY(account,server,id,kind));
    CREATE TABLE IF NOT EXISTS chat_avatars(account TEXT,server TEXT,user TEXT,avatar TEXT,seen INTEGER,
      PRIMARY KEY(account,server,user));`);
   this.db=db;
   this.prunePreviews();this.pruneHistory();
   this.timer=setInterval(()=>{try{this.prunePreviews();this.pruneHistory()}catch{}},3600000);this.timer.unref();
   return db;
  }catch(error){db.close();this.db=null;throw error;}
 }
 close(){clearInterval(this.timer);this.db?.close();this.db=null;}
 accountBytes(account){
  return this.open(false)?.prepare(`SELECT
   (SELECT COALESCE(SUM(LENGTH(CAST(data AS BLOB))),0) FROM chat WHERE account=?) +
   (SELECT COALESCE(SUM(LENGTH(bytes)),0) FROM previews WHERE account=?) +
   (SELECT COALESCE(SUM(LENGTH(avatar)),0) FROM chat_avatars WHERE account=?) total`).get(account,account,account).total||0;
 }
 removeAccount(account){
  const db=this.open(false);if(!db)return;
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare('DELETE FROM chat WHERE account=?').run(account);
   db.prepare('DELETE FROM previews WHERE account=?').run(account);
   db.prepare('DELETE FROM chat_avatars WHERE account=?').run(account);
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  db.exec('PRAGMA incremental_vacuum(512)');
 }
 prunePreviews(){
  const db=this.db;
  db.prepare('DELETE FROM previews WHERE created<?').run(Date.now()-previewAge);
  const total=db.prepare('SELECT COALESCE(SUM(LENGTH(bytes)),0) total FROM previews').get().total;
  if(total>previewLimit){
   const old=db.prepare('SELECT rowid,LENGTH(bytes) size FROM previews ORDER BY created').all();
   const remove=db.prepare('DELETE FROM previews WHERE rowid=?');
   let size=total;
   for(const row of old){if(size<=previewLimit)break;remove.run(row.rowid);size-=row.size;}
  }
  db.exec('PRAGMA incremental_vacuum(32)');
 }
 pruneHistory(now=Date.now()){
  const db=this.db;if(!db)return;
  if(this.retentionDays){
   db.prepare("DELETE FROM chat WHERE CAST(json_extract(data,'$.created') AS INTEGER)<?").run(now-this.retentionDays*86400000);
  }
  // Bound migration work so existing histories do not delay voice processing.
  const rows=db.prepare("SELECT rowid,* FROM chat WHERE json_extract(data,'$.avatar') IS NOT NULL LIMIT 100").all();
  const update=db.prepare('UPDATE chat SET data=? WHERE rowid=?');
  for(const row of rows)update.run(this.compactRow(db,row.account,row.server,JSON.parse(row.data)),row.rowid);
  db.exec('PRAGMA incremental_vacuum(64)');
 }
 compactRow(db,account,server,row){
  if(typeof row.avatar==='string'&&row.user_id){
   db.prepare('INSERT INTO chat_avatars(account,server,user,avatar,seen) VALUES(?,?,?,?,?) ON CONFLICT(account,server,user) DO UPDATE SET avatar=excluded.avatar,seen=excluded.seen WHERE excluded.seen>=seen')
    .run(account,server,row.user_id,row.avatar,row.id||0);
   const {avatar,...compact}=row;
   return JSON.stringify(compact);
  }
  return JSON.stringify(row);
 }
 preview(account,server,url,method){
  if(!['GET','HEAD'].includes(method))return null;
  const match=previewPath.exec(url.split('?')[0]);
  if(!match)return null;
  const [_,id,kind]=match;
  return {id,kind,read:()=>{
   const result=this.open(false)?.prepare('SELECT bytes FROM previews WHERE account=? AND server=? AND id=? AND kind=? AND relay_until<=? AND created>?')
    .get(account,server,id,kind,Date.now(),Date.now()-previewAge);
   return result?.bytes||null;
  },save:(relayUntil,bytes)=>{
   if(method!=='GET'||!Number.isSafeInteger(relayUntil)||relayUntil<=Date.now()||!bytes.length||bytes.length>previewBytes)return;
   const db=this.open(true);
   db.prepare('INSERT OR REPLACE INTO previews(account,server,id,kind,created,relay_until,bytes) VALUES(?,?,?,?,?,?,?)')
    .run(account,server,id,kind,Date.now(),relayUntil,bytes);
   const now=Date.now();
   if(!this.lastPrune||now-this.lastPrune>15000){this.lastPrune=now;this.prunePreviews();}
  }};
 }
 observe(result,url,request,account,server){
  const parsed=new URL(url,'http://localhost'),route=parsed.pathname;
  if(result.status!==200||!streams.has(route))return;
  const value=JSON.parse(result.body),rows=value.messages||value.history||value.events||(value.event?[value.event]:[]);
  const db=this.open(rows.some(row=>row.type==='message'&&row.relay_until>0));
  if(!db)return;
  const save=db.prepare('INSERT OR REPLACE INTO chat(account,server,room,room_group,id,data) VALUES(?,?,?,?,?,?)');
  const update=db.prepare('UPDATE chat SET data=? WHERE account=? AND server=? AND room=? AND room_group=? AND id=?');
  const erase=db.prepare('DELETE FROM chat WHERE account=? AND server=? AND room=? AND room_group=? AND id<=?');
  const deletePreview=db.prepare('DELETE FROM previews WHERE account=? AND server=? AND id=?');
  db.exec('BEGIN IMMEDIATE');
  try{
   for(const row of rows){
    const data=row.data,room=row.room_id||data?.room,group=row.group_id||'';
    if(typeof room!=='string'||!room||!data)continue;
    if(row.type==='message'&&row.relay_until>0&&(!this.retentionDays||row.created>=Date.now()-this.retentionDays*86400000))save.run(account,server,room,group,row.id,this.compactRow(db,account,server,row));
    if(row.type==='history-clear')erase.run(account,server,room,group,Number(data.through)||0);
    if(row.type==='message-update'){
     const saved=db.prepare('SELECT data FROM chat WHERE account=? AND server=? AND room=? AND room_group=? AND id=?').get(account,server,room,group,data.id);
     if(!saved||!data.data?.recalled)continue;
     const message=JSON.parse(saved.data);
     for(const file of message.data.attachments||[])deletePreview.run(account,server,file.id);
     update.run(JSON.stringify({...message,data:data.data}),account,server,room,group,data.id);
    }
    if(row.type==='file-update'&&typeof data.id==='string'){
     const messages=db.prepare(`SELECT id,data FROM chat WHERE account=? AND server=? AND room=? AND room_group=?
      AND EXISTS(SELECT 1 FROM json_each(chat.data,'$.data.attachments') WHERE json_extract(value,'$.id')=?)`).all(account,server,room,group,data.id);
     for(const item of messages){
      const message=JSON.parse(item.data);
      const removed=!data.available||!!data.removedReason;
      if(removed)deletePreview.run(account,server,data.id);
      message.data.attachments=message.data.attachments.map(file=>file.id===data.id?{...file,...data,...(removed?{available:false,removedReason:data.removedReason||'recalled'}:{})}:file);
      update.run(JSON.stringify(message),account,server,room,group,item.id);
     }
    }
   }
   if(value.clearedThrough>0){
    const room=parsed.searchParams.get('room')||value.room?.id;
    const group=parsed.searchParams.get('group')||(route==='/api/room/enter'&&value.historyGroup?value.historyGroup:'')||'';
    if(room)erase.run(account,server,room,group,value.clearedThrough);
   }
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  const entering=route==='/api/room/enter';
  if(route!=='/api/room/history'&&!entering)return;
  const room=parsed.searchParams.get('room')||value.room?.id||request?.room;
  const group=parsed.searchParams.get('group')||(entering?rows[0]?.group_id||value.historyGroup:'')||'';
  if(!room)return;
  const limit=entering?100:Math.floor(Math.max(1,Math.min(100,Number(parsed.searchParams.get('limit'))||50)));
  const before=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Number(parsed.searchParams.get('before'))||Number.MAX_SAFE_INTEGER));
  const query=(parsed.searchParams.get('q')||'').trim().slice(0,200).toLowerCase();
  const cached=db.prepare(`SELECT data FROM chat WHERE account=? AND server=? AND room=? AND room_group=? AND id<?
   AND (?='' OR instr(lower(data),?)>0) ORDER BY id DESC LIMIT ?`).all(account,server,room,group,before,query,query,limit+1);
  if(!cached.length)return;
  const local=cached.map(({data})=>this.decorate(db,account,server,JSON.parse(data)));
  const byID=new Map([...local,...rows.map(row=>this.decorate(db,account,server,row))].map(row=>[row.id,row]));
  const newest=[...byID.values()].sort((a,b)=>b.id-a.id);
  const combined=newest.slice(0,limit).reverse();
  if(entering)value.history=combined;else{
   value.messages=combined;
   value.cursor=Math.max(value.cursor||0,combined.at(-1)?.id||0);
   value.hasMore=value.hasMore||newest.length>limit;
  }
  result.body=Buffer.from(JSON.stringify(value));
 }
 decorate(db,account,server,row){
  if(row.avatar===undefined&&row.user_id){
   const person=db.prepare('SELECT avatar FROM chat_avatars WHERE account=? AND server=? AND user=?').get(account,server,row.user_id);
   if(person)row={...row,avatar:person.avatar};
  }
  if(!row.data?.attachments)return row;
  const now=Date.now();
  return {...row,data:{...row.data,attachments:row.data.attachments.map(file=>{
   if(!file.relay||file.permanent||!file.expires||file.expires>now||file.removedReason)return file;
   const previewLocal=!!db.prepare("SELECT 1 FROM previews WHERE account=? AND server=? AND id=? AND kind='thumb' AND created>?").get(account,server,file.id,now-previewAge);
   return {...file,available:false,canManage:false,canRecall:false,previewLocal};
  })}};
 }
}
