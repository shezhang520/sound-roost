import {createHmac, randomUUID, timingSafeEqual} from 'node:crypto';
import {existsSync, mkdirSync, realpathSync, renameSync, rmSync} from 'node:fs';
import path from 'node:path';
import {noLinks} from './storage-location.mjs';
import {archiveName,descriptorName} from './extension-package.mjs';
import {readPluginFolder, writePluginFolder} from './robot-plugin-host.mjs';

const samePath = (a,b) => process.platform==='win32' ? a.toLowerCase()===b.toLowerCase() : a===b;
function includesPath(parent, child) {
 const relative=path.relative(parent,child);
 return !relative||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));
}

export function installPluginFolder(robots, user, pkg, proof, save, prepare) {
 const root=robots.folder(user.id);
 mkdirSync(root,{recursive:true});
 const dest=noLinks(root,path.join(root,pkg.value.id));
 let source;
 if(proof){
  const {request,expires,manifest,mac}=proof;
  if(process.platform!=='win32'||!/^[a-f0-9-]{36}$/.test(request)||!Number.isSafeInteger(expires)||expires<Date.now()||expires>Date.now()+600000||
    typeof manifest!=='string'||!path.isAbsolute(manifest)||manifest.length>1000||path.basename(manifest)!=='manifest.json'||!/^[a-f0-9]{64}$/.test(mac))throw Error('插件文件夹选择已失效，请重新导入');
  const expected=createHmac('sha256',robots.s.gatewayToken).update(`${request}\n${expires}\n${manifest}`).digest();
  if(!timingSafeEqual(Buffer.from(mac,'hex'),expected))throw Error('插件文件夹来源校验失败，请重新选择');
  source=path.dirname(path.resolve(manifest));
  if(!samePath(source,realpathSync(source))||!samePath(path.resolve(manifest),realpathSync(manifest)))throw Error('插件文件夹不能通过链接导入');
  if((includesPath(robots.root,source)&&!samePath(dest,source))||includesPath(source,robots.root)||includesPath(robots.s.root,source))throw Error('请选择独立的插件文件夹');
  if(readPluginFolder(path.dirname(source),path.basename(source)).sha256!==pkg.sha256)throw Error('插件内容已变化，请重新检查并确认权限');
  if(samePath(dest,source)){
   if(prepare)throw Error('请选择解压后的原始插件文件夹重新导入');
   save();return{moved:false};
  }
  if(!prepare&&[archiveName,descriptorName].some(name=>existsSync(path.join(source,name))))throw Error('插件未通过本机服务验证');
 }

 const stage=noLinks(root,path.join(root,'.import-'+randomUUID())),backup=noLinks(root,path.join(root,'.backup-'+randomUUID()));
 let moved=false,parked,installed=false,replaced=false;
 try{
  if(source){
   try{renameSync(source,stage);moved=true}
   catch(error){
    if(error.code!=='EXDEV')throw error;
    writePluginFolder(root,pkg.value,path.basename(stage));
    parked=noLinks(path.dirname(source),path.join(path.dirname(source),'.tongpin-import-'+randomUUID()));
    renameSync(source,parked);
   }
  }else writePluginFolder(root,pkg.value,path.basename(stage));
  if(source){
   const selected=parked||stage;
   if(readPluginFolder(path.dirname(selected),path.basename(selected)).sha256!==pkg.sha256)throw Error('插件内容已变化，请重新检查并确认权限');
  }
  if(prepare)prepare(stage,moved);
  if(existsSync(dest)){renameSync(dest,backup);replaced=true}
  renameSync(stage,dest);installed=true;
  save();
 }catch(error){
  if(installed)renameSync(dest,stage);
  if(replaced)renameSync(backup,dest);
  if(moved)renameSync(stage,source);
  if(parked&&existsSync(parked))renameSync(parked,source);
  if(existsSync(stage))rmSync(stage,{recursive:true,force:true});
  throw error;
 }
 for(const extra of [replaced?backup:null,parked]){
  if(!extra)continue;
  try{rmSync(extra,{recursive:true,force:true})}catch{return{moved:!!source,cleanupPending:extra}}
 }
 return {moved:!!source};
}
