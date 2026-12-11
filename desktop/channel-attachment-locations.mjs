import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {noLinks} from './storage-location.mjs';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const part=/^\.upload-[a-f0-9-]{36}\.part$/;
const stored=/^[a-f0-9-]{36}_.+/;
const marker='.tongpin-channel-attachments.json';
const comparable=value=>process.platform==='win32'?value.toLowerCase():value;
const fail=message=>Object.assign(Error(message),{status:409});

export class ChannelAttachmentLocations{
 constructor(db,root){this.db=db;this.root=root}
 active(room){return this.db.prepare('SELECT upload_location AS id FROM channel_storage WHERE room_id=?').get(room)?.id||''}
 folder(row){
  if(!uuid.test(row.id)||!uuid.test(row.room_id)||!path.isAbsolute(row.base))throw fail('频道附件目录配置无效');
  const dir=noLinks(row.base,path.join(row.base,'声栖附件-'+row.room_id+'-'+row.id.slice(0,8)));
  if(comparable(realpathSync(row.base))!==comparable(row.base))throw fail('频道附件目录不能使用链接');
  return dir;
 }
 checked(row){
  if(!row)throw fail('频道附件保存位置不存在');
  const dir=this.folder(row),proof=JSON.parse(readFileSync(noLinks(dir,path.join(dir,marker)),'utf8'));
  if(proof.room!==row.room_id||proof.id!==row.id)throw fail('频道附件目录校验失败');
  return dir;
 }
 directory(room,id){
  try{return this.checked(this.db.prepare('SELECT * FROM channel_attachment_locations WHERE id=? AND room_id=?').get(id,room))}
  catch{throw fail('频道附件目录不可用，请检查磁盘和目录权限')}
 }
 configure(room,base){
  if(base===null){this.db.prepare("UPDATE channel_storage SET upload_location='' WHERE room_id=?").run(room);return}
  if(typeof base!=='string'||!path.isAbsolute(base)||base.length>1000||base.includes('\0'))throw fail('请选择有效的保存文件夹');
  base=realpathSync(base);
  const relative=path.relative(this.root,base);
  if(!relative||relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative))throw fail('请在默认频道资料目录外选择文件夹，或恢复默认位置');
  let row=this.db.prepare('SELECT * FROM channel_attachment_locations WHERE room_id=? AND base=?').get(room,base);
  if(row)this.checked(row);
  else{
   row={id:randomUUID(),room_id:room,base};
   const dir=this.folder(row),proof=path.join(dir,marker);
   mkdirSync(dir);
   try{
    writeFileSync(proof,JSON.stringify({room,id:row.id}),{flag:'wx'});
    this.db.prepare('INSERT INTO channel_attachment_locations(id,room_id,base) VALUES(?,?,?)').run(row.id,room,base);
   }catch(error){try{if(existsSync(proof))unlinkSync(proof);rmdirSync(dir)}catch{}throw error}
  }
  this.db.prepare('UPDATE channel_storage SET upload_location=? WHERE room_id=?').run(row.id,room);
 }
 startup(){
  for(const row of this.db.prepare('SELECT l.* FROM channel_attachment_locations l JOIN rooms r ON r.id=l.room_id').all())try{
   const dir=this.checked(row);
   const hasFile=this.db.prepare('SELECT 1 FROM attachments WHERE id=? AND location_id=?');
   for(const name of readdirSync(dir))if(part.test(name)||stored.test(name)&&!hasFile.get(name.slice(0,36),row.id))try{unlinkSync(noLinks(dir,path.join(dir,name)))}catch{}
  }catch{}
 }
 collectDeleted(room){
  for(const row of this.db.prepare(`SELECT l.* FROM channel_attachment_locations l WHERE NOT EXISTS(SELECT 1 FROM rooms r WHERE r.id=l.room_id)${room?' AND l.room_id=?':''}`).all(...(room?[room]:[])))try{
   const dir=this.folder(row),forget=()=>this.db.prepare('DELETE FROM channel_attachment_locations WHERE id=?').run(row.id);
   // Keep the record if a drive is unplugged. Retry after it returns.
   if(!existsSync(dir)){forget();continue}
   this.checked(row);
   for(const name of readdirSync(dir))if(part.test(name)||stored.test(name)){
    const file=noLinks(dir,path.join(dir,name));
    if(lstatSync(file).isFile())unlinkSync(file);
   }
   const remaining=readdirSync(dir);
   if(remaining.length===1&&remaining[0]===marker){unlinkSync(path.join(dir,marker));try{rmdirSync(dir)}catch{}}
   forget();
  }catch{}
 }
}
