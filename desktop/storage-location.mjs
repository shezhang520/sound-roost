import path from 'node:path';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,readdirSync,lstatSync,realpathSync,cpSync,rmSync,rmdirSync,unlinkSync,statSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const ownerOf=dataDir=>createHash('sha256').update(path.resolve(dataDir).toLowerCase()).digest('hex');
export const atomicJSON=(file,value)=>{const temp=file+'.'+randomUUID()+'.tmp';writeFileSync(temp,JSON.stringify(value));renameSync(temp,file)};
export function within(base,target){const root=path.resolve(base),value=path.resolve(target);if(value===root||!value.startsWith(root+path.sep))throw Error('保存路径超出频道目录');return value}
export function noLinks(base,target){const absolute=within(base,target);let cursor=path.resolve(base);if(existsSync(cursor)&&lstatSync(cursor).isSymbolicLink())throw Error('保存目录不能是链接');for(const part of path.relative(cursor,absolute).split(path.sep)){cursor=path.join(cursor,part);if(existsSync(cursor)&&lstatSync(cursor).isSymbolicLink())throw Error('频道目录中不能使用链接')}return absolute}
function checkpoint(file){if(!existsSync(file))return;const db=new DatabaseSync(file);try{db.exec('PRAGMA busy_timeout=5000; PRAGMA wal_checkpoint(TRUNCATE)');if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('频道数据库检查失败')}finally{db.close()}}
function progress(message){const file=process.env.TONGPIN_STATUS_FILE;if(file)atomicJSON(file,{starting:true,message})}
export class StorageLocation{
 constructor(dataDir){this.dataDir=path.resolve(dataDir);mkdirSync(this.dataDir,{recursive:true});this.configFile=path.join(this.dataDir,'storage-location.json');this.owner=ownerOf(this.dataDir);this.portable=false;try{const m=JSON.parse(readFileSync(path.join(this.dataDir,'.tongpin-mainserver.json'),'utf8'));if(m.format==='tongpin-mainserver-v1'&&/^[a-f0-9-]{36}$/.test(m.id)){this.owner='mainserver:'+m.id;this.portable=true}}catch{}if(existsSync(this.configFile)){try{this.config=JSON.parse(readFileSync(this.configFile,'utf8'))}catch{throw Error('频道保存位置配置无法读取，请检查 storage-location.json')}}else this.config={base:this.dataDir};if(this.portable&&this.config.base==='.')this.config.base=this.dataDir;if(!path.isAbsolute(this.config.base||''))throw Error('频道保存位置配置无效');this.root=path.join(path.resolve(this.config.base),'pingduanfile');this.initialize();}
 marker(root){return path.join(root,'.tongpin-storage.json')}
 owned(root){try{return path.basename(path.resolve(root)).toLowerCase()==='pingduanfile'&&JSON.parse(readFileSync(this.marker(root),'utf8')).owner===this.owner&&!lstatSync(root).isSymbolicLink()}catch{return false}}
 initialize(){
  if(existsSync(this.root)&&readdirSync(this.root).length&&!this.owned(this.root))throw Error('频道保存目录已被其他资料使用，请更换位置');
  mkdirSync(this.root,{recursive:true});if(!existsSync(this.marker(this.root)))atomicJSON(this.marker(this.root),{owner:this.owner,version:1});
  const legacy=path.join(this.dataDir,'tongpin.sqlite'),current=path.join(this.root,'index.sqlite');
  if(!existsSync(current)&&existsSync(legacy)){progress('正在迁移旧版频道和聊天记录…');checkpoint(legacy);const backup=path.join(this.dataDir,'tongpin-before-0.9.sqlite');if(!existsSync(backup))cpSync(legacy,backup);cpSync(legacy,current);checkpoint(current);unlinkSync(legacy);for(const suffix of ['-wal','-shm'])try{unlinkSync(legacy+suffix)}catch{}}
  if(this.config.pendingBase&&path.resolve(this.config.pendingBase)!==path.resolve(this.config.base))this.migrate(this.config.pendingBase);
  this.dbFile=path.join(this.root,'index.sqlite');
 }
 configure(base){
  if(typeof base!=='string'||!path.isAbsolute(base)||base.length>1000||base.includes('\0'))throw Error('请选择有效的保存文件夹');base=path.resolve(base);const destination=path.join(base,'pingduanfile'),old=path.resolve(this.root);
  if(destination===old){this.config.pendingBase=null;this.config.error='';atomicJSON(this.configFile,this.config);return this.info()}
  if(destination.startsWith(old+path.sep)||old.startsWith(destination+path.sep))throw Error('新旧保存目录不能互相包含');
  if(existsSync(destination)&&readdirSync(destination).length)throw Error('目标 pingduanfile 文件夹已有内容，请选择未使用的位置');
  mkdirSync(base,{recursive:true});if(lstatSync(base).isSymbolicLink())throw Error('保存文件夹不能是链接');const probe=path.join(base,'.tongpin-write-'+randomUUID());writeFileSync(probe,'');unlinkSync(probe);
  this.config.pendingBase=base;this.config.error='';atomicJSON(this.configFile,this.config);return this.info();
 }
 migrate(base){
  const previousRoot=this.root,destination=path.join(path.resolve(base),'pingduanfile'),stage=path.join(path.resolve(base),'.tongpin-move-'+randomUUID());
  try{
   if(!this.owned(previousRoot)||destination===previousRoot||destination.startsWith(previousRoot+path.sep)||previousRoot.startsWith(destination+path.sep))throw Error('迁移目录检查失败');
   if(existsSync(destination)&&readdirSync(destination).length)throw Error('目标保存目录已有内容，原位置继续使用');
   progress('正在迁移频道文件，请稍候…');checkpoint(path.join(previousRoot,'index.sqlite'));
   cpSync(previousRoot,stage,{recursive:true,errorOnExist:true,force:false,filter:source=>{if(lstatSync(source).isSymbolicLink())throw Error('目录含有链接，迁移已停止');return true}});
   // Compare every copied file size; verify the database before switching the active root.
   const compare=(left,right)=>{for(const name of readdirSync(left)){const a=path.join(left,name),b=path.join(right,name);if(lstatSync(a).isDirectory())compare(a,b);else if(!existsSync(b)||statSync(a).size!==statSync(b).size)throw Error('迁移文件校验失败')}};compare(previousRoot,stage);checkpoint(path.join(stage,'index.sqlite'));
   if(existsSync(destination))rmdirSync(destination);renameSync(stage,destination);
   const next={...this.config,base:path.resolve(base),pendingBase:null,error:''};atomicJSON(this.configFile,next);this.config=next;this.root=destination;
   progress('迁移完成，正在打开频道…');
   if(this.owned(previousRoot)){const checked=within(path.dirname(previousRoot),previousRoot);rmSync(checked,{recursive:true,force:true})}
  }catch(error){
   if(this.root===destination){this.config.error='新位置已启用，但旧副本暂未清理：'+error.message;atomicJSON(this.configFile,this.config);return}
   this.config.error='迁移未完成，继续使用原保存位置：'+error.message;atomicJSON(this.configFile,this.config);
   if(existsSync(stage)&&path.dirname(stage)===path.resolve(base)&&path.basename(stage).startsWith('.tongpin-move-'))rmSync(within(base,stage),{recursive:true,force:true});
  }
 }
 info(){return{root:this.root,base:this.config.base,pending:this.config.pendingBase?path.join(this.config.pendingBase,'pingduanfile'):null,pendingBase:this.config.pendingBase||null,restartRequired:!!this.config.pendingBase,error:this.config.error||''}}
}
