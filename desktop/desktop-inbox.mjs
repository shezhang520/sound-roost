import {chatMentionKind,decodeChat} from '../lib/chat-format.mjs';
import {readableGroup} from '../lib/channel-groups.mjs';

const ttl=90*86400000;
const readTTL=7*86400000;
const codePattern=/^[A-Z0-9-]{6,64}$/;
const groupPattern=/^[a-f0-9-]{36}$/;
const compact=(value,length)=>String(value||'').replace(/\s+/g,' ').trim().slice(0,length);

export class DesktopInbox{
 constructor(db){this.db=db;this.ready=false;this.scanned=new Map()}
 open(){
  if(this.ready)return;
  this.db.exec(`CREATE TABLE IF NOT EXISTS desktop_inbox (
   account TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, fingerprint TEXT NOT NULL,
   channel TEXT NOT NULL, title TEXT NOT NULL, room_group TEXT NOT NULL, message INTEGER NOT NULL,
   actor TEXT NOT NULL, preview TEXT NOT NULL, at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0,
   read_at INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY(account,id)
  ); CREATE INDEX IF NOT EXISTS desktop_inbox_time ON desktop_inbox(account,at DESC);
  CREATE TABLE IF NOT EXISTS desktop_inbox_clear(account TEXT PRIMARY KEY, through INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS desktop_inbox_dismissed(
   account TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(account,id)
  );
  CREATE TABLE IF NOT EXISTS desktop_inbox_rosters(
   channel TEXT PRIMARY KEY, roster TEXT NOT NULL
  );`);
  if(!this.db.prepare('PRAGMA table_info(desktop_inbox)').all().some(column=>column.name==='read_at'))
   this.db.exec('ALTER TABLE desktop_inbox ADD COLUMN read_at INTEGER NOT NULL DEFAULT 0');
  this.db.prepare('UPDATE desktop_inbox SET read_at=? WHERE read=1 AND read_at=0').run(Date.now());
  this.db.exec(`CREATE INDEX IF NOT EXISTS desktop_inbox_read_time ON desktop_inbox(account,read_at);
   CREATE TABLE IF NOT EXISTS desktop_inbox_action_reads(account TEXT NOT NULL,id TEXT NOT NULL,read_at INTEGER NOT NULL,PRIMARY KEY(account,id));`);
  this.ready=true;
 }
 add(account,entry){
  if(!account||!codePattern.test(entry.channel)||!Number.isSafeInteger(entry.at)||entry.at<Date.now()-ttl||entry.at>Date.now()+86400000)return;
  this.open();
  const cleared=this.db.prepare('SELECT through FROM desktop_inbox_clear WHERE account=?').get(account);
  if(cleared&&entry.at<=cleared.through||this.db.prepare('SELECT 1 FROM desktop_inbox_dismissed WHERE account=? AND id=?').get(account,'notice:'+entry.id))return;
  this.db.prepare('INSERT OR IGNORE INTO desktop_inbox(account,id,kind,fingerprint,channel,title,room_group,message,actor,preview,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
   .run(account,entry.id,entry.kind,entry.fingerprint,entry.channel,compact(entry.title,70),entry.group||'',entry.message||0,compact(entry.actor,60),compact(entry.preview,220),entry.at);
 }
 mention(account,fingerprint,channel,title,recipient,message){
  if(!Number.isSafeInteger(message?.id)||message.id<1||!recipient||message.user_id===recipient||message.data?.recalled)return;
  const group=message.group_id||'';
  if(group&&!groupPattern.test(group))return;
  const body=decodeChat(message.data?.text);
  const kind=chatMentionKind(body.parts,recipient,message.data?.mentionAll);
  if(!kind)return;
  this.add(account,{id:`mention:${fingerprint}:${channel}:${message.id}`,kind,fingerprint,channel,title,group,message:message.id,actor:message.name,preview:body.text,at:message.created});
 }
 departure(account,fingerprint,channel,title,kind,{id=Date.now(),at=Date.now(),name=''}={}){
  this.add(account,{id:`departure:${fingerprint}:${channel}:${kind}:${id}`,kind,fingerprint,channel,title,actor:name,at});
 }
 forgetMention(account,fingerprint,channel,message){
  if(!Number.isSafeInteger(message)||message<1)return;
  this.open();
  this.db.prepare("DELETE FROM desktop_inbox WHERE account=? AND id=? AND kind IN ('mention','mention-all')").run(account,`mention:${fingerprint}:${channel}:${message}`);
 }
 observeRoster(row,members){
  if(!Array.isArray(members)||members.length>100)return;
  const roster=Object.fromEntries(members.filter(member=>typeof member.id==='string'&&member.id.length<=64&&member.role!=='robot')
   .map(member=>[member.id,{name:compact(member.name,60),joined:Number(member.joined)||0}]));
  this.open();
  const previous=this.db.prepare('SELECT roster FROM desktop_inbox_rosters WHERE channel=?').get(row.id);
  if(previous)for(const [id,member] of Object.entries(JSON.parse(previous.roster))){
   if(Object.hasOwn(roster,id)&&(!member.joined||member.joined===roster[id].joined))continue;
   this.departure(row.user_id,row.server_fp,row.room_code,row.room_name,'member-departed',{id:id+':'+member.joined,name:member.name});
  }
  this.db.prepare('INSERT INTO desktop_inbox_rosters(channel,roster) VALUES(?,?) ON CONFLICT(channel) DO UPDATE SET roster=excluded.roster')
   .run(row.id,JSON.stringify(roster));
 }
 forgetRoster(id){
  this.open();
  this.db.prepare('DELETE FROM desktop_inbox_rosters WHERE channel=?').run(id);
 }
 scanLocal(account){
  const now=Date.now();
  if(now-(this.scanned.get(account)||0)<6000)return;
  this.scanned.set(account,now);
  const rows=this.db.prepare(`SELECT e.id,e.created,e.data,e.user_id,e.group_id,u.name,r.code,r.name title
   FROM members m JOIN rooms r ON r.id=m.room_id JOIN events e ON e.room_id=r.id JOIN users u ON u.id=e.user_id
   LEFT JOIN channel_group_reads seen ON seen.room_id=r.id AND seen.user_id=m.user_id AND seen.group_id=e.group_id
   WHERE m.user_id=? AND e.type='message' AND e.user_id<>m.user_id AND e.created>=MAX(m.joined,?)
    AND e.id>COALESCE(seen.through_id,0) AND instr(e.data,?)>0 AND ${readableGroup('e.group_id','r.id','m.user_id','m.role','r.owner')}
   ORDER BY e.id DESC LIMIT 200`).all(account,now-ttl,'(tongpin://member/'+account+')');
  const broadcasts=this.db.prepare(`SELECT e.id,e.created,e.data,e.user_id,e.group_id,u.name,r.code,r.name title
   FROM members m JOIN rooms r ON r.id=m.room_id JOIN events e ON e.room_id=r.id JOIN users u ON u.id=e.user_id
   WHERE m.user_id=? AND e.type='message' AND e.user_id<>m.user_id AND e.created>=MAX(m.joined,?)
    AND json_extract(e.data,'$.mentionAll')=1 AND ${readableGroup('e.group_id','r.id','m.user_id','m.role','r.owner')}
   ORDER BY e.id DESC LIMIT 200`).all(account,now-ttl);
  for(const {code,title,...row} of [...rows,...broadcasts])this.mention(account,'',code,title,account,{...row,data:JSON.parse(row.data)});
  const departures=this.db.prepare(`SELECT e.id,e.created,e.data,r.code,r.name title FROM members m
   JOIN rooms r ON r.id=m.room_id JOIN events e ON e.room_id=r.id
   WHERE m.user_id=? AND e.type='membership-notice' AND e.user_id<>m.user_id AND e.created>=MAX(m.joined,?)
   ORDER BY e.id DESC LIMIT 100`).all(account,now-ttl);
  for(const row of departures){
   const {action,name}=JSON.parse(row.data);
   this.departure(account,'',row.code,row.title,action==='leave'?'member-left':'member-removed',{id:row.id,at:row.created,name});
  }
  this.db.prepare('DELETE FROM desktop_inbox WHERE account=? AND at<?').run(account,now-ttl);
  this.db.prepare('DELETE FROM desktop_inbox_dismissed WHERE account=? AND at<?').run(account,now-ttl);
 }
 list(account){
  this.open();
  this.scanLocal(account);
  this.pruneRead(account);
  const items=this.db.prepare(`SELECT n.id,n.kind,n.channel,n.title,n.room_group AS "group",n.message,n.actor,n.preview,n.at,n.read,s.id saved
   FROM desktop_inbox n LEFT JOIN saved_channels s ON s.user_id=n.account AND s.server_fp=n.fingerprint AND s.room_code=n.channel
   WHERE n.account=? ORDER BY n.at DESC,n.rowid DESC LIMIT 200`).all(account);
  const unread=this.db.prepare('SELECT COUNT(*) n FROM desktop_inbox WHERE account=? AND read=0').get(account).n;
  const dismissed=this.db.prepare("SELECT id FROM desktop_inbox_dismissed WHERE account=? AND id NOT LIKE 'notice:%' ORDER BY at DESC LIMIT 4096").all(account).map(row=>row.id);
  const actionRead=this.db.prepare('SELECT id FROM desktop_inbox_action_reads WHERE account=? ORDER BY read_at DESC LIMIT 4096').all(account).map(row=>row.id);
  return {items,unread,dismissed,actionRead};
 }
 pruneRead(account,now=Date.now()){
  this.open();
  if(!this.db.prepare('SELECT 1 FROM desktop_inbox WHERE account=? AND read_at>0 AND read_at<=? LIMIT 1').get(account,now-readTTL)&&
   !this.db.prepare('SELECT 1 FROM desktop_inbox_action_reads WHERE account=? AND read_at<=? LIMIT 1').get(account,now-readTTL))return;
  this.db.exec('BEGIN IMMEDIATE');
  try{
   this.db.prepare("INSERT OR IGNORE INTO desktop_inbox_dismissed(account,id,at) SELECT account,'notice:'||id,? FROM desktop_inbox WHERE account=? AND read=1 AND read_at>0 AND read_at<=?").run(now,account,now-readTTL);
   this.db.prepare('DELETE FROM desktop_inbox WHERE account=? AND read=1 AND read_at>0 AND read_at<=?').run(account,now-readTTL);
   this.db.prepare('INSERT OR IGNORE INTO desktop_inbox_dismissed(account,id,at) SELECT account,id,? FROM desktop_inbox_action_reads WHERE account=? AND read_at<=?').run(now,account,now-readTTL);
   this.db.prepare('DELETE FROM desktop_inbox_action_reads WHERE account=? AND read_at<=?').run(account,now-readTTL);
   this.db.exec('COMMIT');
  }catch(error){this.db.exec('ROLLBACK');throw error}
 }
 remove(account,id,action=false){
  this.open();
  this.db.exec('BEGIN IMMEDIATE');
  try{
   if(action||this.db.prepare('SELECT 1 FROM desktop_inbox WHERE account=? AND id=?').get(account,id))
    this.db.prepare('INSERT OR IGNORE INTO desktop_inbox_dismissed(account,id,at) VALUES(?,?,?)').run(account,action?id:'notice:'+id,Date.now());
   if(action)this.db.prepare('DELETE FROM desktop_inbox_action_reads WHERE account=? AND id=?').run(account,id);
   else this.db.prepare('DELETE FROM desktop_inbox WHERE account=? AND id=?').run(account,id);
   this.db.exec('COMMIT');
  }catch(error){this.db.exec('ROLLBACK');throw error}
 }
 readAction(account,id){
  this.open();
  this.db.prepare('INSERT OR IGNORE INTO desktop_inbox_action_reads(account,id,read_at) VALUES(?,?,?)').run(account,id,Date.now());
 }
 clear(account,actions){
  this.open();
  const now=Date.now(),dismiss=this.db.prepare('INSERT INTO desktop_inbox_dismissed(account,id,at) VALUES(?,?,?) ON CONFLICT(account,id) DO UPDATE SET at=excluded.at');
  this.db.exec('BEGIN IMMEDIATE');
  try{
   this.db.prepare('INSERT INTO desktop_inbox_clear(account,through) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET through=MAX(through,excluded.through)').run(account,now);
   // A server clock can be ahead of this device. Remember those specific
   // notifications instead of advancing the cutoff past new local events.
   for(const {id} of this.db.prepare('SELECT id FROM desktop_inbox WHERE account=? AND at>?').all(account,now))dismiss.run(account,'notice:'+id,now);
   for(const id of actions){
    dismiss.run(account,id,now);
    this.db.prepare('DELETE FROM desktop_inbox_action_reads WHERE account=? AND id=?').run(account,id);
   }
   this.db.prepare('DELETE FROM desktop_inbox WHERE account=?').run(account);
   this.db.exec('COMMIT');
  }catch(error){
   this.db.exec('ROLLBACK');
   throw error;
  }
 }
 read(account,id){
  this.open();
  this.scanLocal(account);
  if(id==='all')this.db.prepare('UPDATE desktop_inbox SET read=1,read_at=? WHERE account=? AND read=0').run(Date.now(),account);
  else if(typeof id==='string'&&id.length<=240)this.db.prepare('UPDATE desktop_inbox SET read=1,read_at=? WHERE account=? AND id=? AND read=0').run(Date.now(),account,id);
 }
}
