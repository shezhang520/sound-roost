import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {companionSkinFormat,weatherAnimationKinds,weatherFrameSize,weatherAnimationLimit,weatherAnimationFile,missingWeatherAnimation,invalidWeatherAnimation,requiredSkinFiles} from '../lib/companion-weather.mjs';

const prefix='data:image/png;base64,';
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
export const companionSkinLimit=1024*1024;
const animationSheetLimit=384*1024;
export const companionSkinRequestLimit=4*1024*1024;
const maxSkins=16;
const isID=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const cleanName=value=>typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,48):'';
const skinFolder=folder=>path.join(folder,'companion-skins');
const skinFile=(folder,id,suffix='')=>path.join(skinFolder(folder),id+suffix+'.png');

function decodePNG(data,width,limit,error,height=width){
 if(typeof data!=='string'||!data.startsWith(prefix)||data.length>prefix.length+Math.ceil(limit/3)*4)
  throw Error(error);
 const png=Buffer.from(data.slice(prefix.length),'base64');
 if(png.length<45||png.length>limit||!png.subarray(0,8).equals(signature)||png.readUInt32BE(8)!==13||png.toString('ascii',12,16)!=='IHDR'||png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height||!png.subarray(-8,-4).equals(Buffer.from('IEND')))
  throw Error(error);
 return png;
}

function decodeWeatherAnimations(animations){
 return weatherAnimationKinds.map(kind=>{
  const file=weatherAnimationFile(kind);
  const data=animations?.[kind];
  if(!data)throw Error(missingWeatherAnimation.replace('{0}',file));
  return [kind,decodePNG(data,4*weatherFrameSize,weatherAnimationLimit,invalidWeatherAnimation.replace('{0}',file),weatherFrameSize)];
 });
}

function atomic(file,data){
 const pending=file+'.tmp';
 try{writeFileSync(pending,data,{mode:0o600});renameSync(pending,file)}
 finally{rmSync(pending,{force:true})}
}

function loadLibrary(folder,file){
 try{
  const {active,entries}=JSON.parse(readFileSync(file,'utf8'));
  const skins=Array.isArray(entries)?entries.filter(entry=>isID(entry?.id)&&cleanName(entry.name)&&existsSync(skinFile(folder,entry.id))).slice(0,maxSkins):[];
  return {active:skins.some(skin=>skin.id===active)?active:'',entries:skins};
 }catch{
  const library={active:'',entries:[]};
  if(existsSync(file))return library;
  try{
   const legacy=JSON.parse(readFileSync(path.join(folder,'companion-skin.json'),'utf8'));
   addSkin(folder,library,legacy);
   atomic(file,JSON.stringify(library));
  }catch{}
  return library;
 }
}

function addSkin(folder,library,skin,weatherAnimations=[]){
 const name=cleanName(skin?.name);
 if(!name)throw Error('请填写桌宠名称');
 const png=decodePNG(skin.image,1024,companionSkinLimit,'皮肤需要是 1024 × 1024 的 PNG 精灵表，每帧 256 × 256');
 const preview=skin.preview?decodePNG(skin.preview,72,65536,'无法读取桌宠皮肤'):null;
 const extra=skin.idleExtra?decodePNG(skin.idleExtra,512,animationSheetLimit,'待机动画需要 512 × 512 的 idle-extra.png，文件不超过 384 KiB'):null;
 const weather=skin.weather?decodePNG(skin.weather,512,animationSheetLimit,'天气动画需要 512 × 512 的 weather.png，文件不超过 384 KiB'):null;
 const baseHash=createHash('sha256').update(png).digest('hex');
 const idleId=extra?createHash('sha256').update('tongpin-desktop-pet-v2:'+baseHash+':').update(extra).digest('hex'):baseHash;
 const legacyId=weather?createHash('sha256').update('tongpin-desktop-pet-v3:'+idleId+':').update(weather).digest('hex'):idleId;
 let id=legacyId;
 if(weatherAnimations.length){
  const hash=createHash('sha256').update(companionSkinFormat+':'+idleId+':');
  for(const [,image] of weatherAnimations)hash.update(createHash('sha256').update(image).digest());
  id=hash.digest('hex');
 }
 const previous=library.entries.find(entry=>entry.id===id);
 if(!previous&&library.entries.length>=maxSkins)throw Error('桌宠库最多保存 16 套皮肤，请先删除一套');
 mkdirSync(skinFolder(folder),{recursive:true});
 if(!existsSync(skinFile(folder,id)))atomic(skinFile(folder,id),png);
 if(preview&&!existsSync(skinFile(folder,id,'-preview')))atomic(skinFile(folder,id,'-preview'),preview);
 if(extra&&!existsSync(skinFile(folder,id,'-idle-extra')))atomic(skinFile(folder,id,'-idle-extra'),extra);
 if(weather&&!existsSync(skinFile(folder,id,'-weather')))atomic(skinFile(folder,id,'-weather'),weather);
 for(const [kind,image] of weatherAnimations){
  const file=skinFile(folder,id,'-weather-'+kind);
  if(!existsSync(file))atomic(file,image);
 }
 if(!previous)library.entries.push({id,name,...(weatherAnimations.length?{weatherFormat:4}:{})});
 library.active=id;
}

export function companionSkin(folder,options={}){
 const file=path.join(skinFolder(folder),'library.json');
 const library=loadLibrary(folder,file);
 const {action,id}=options||{};
 if(action==='import'||action==='set'){
  if(!options.skin?.idleExtra||!options.skin?.image)throw Error(requiredSkinFiles);
  const {name,image,preview,idleExtra,weatherAnimations}=options.skin;
  addSkin(folder,library,{name,image,preview,idleExtra},decodeWeatherAnimations(weatherAnimations));
  atomic(file,JSON.stringify(library));
 }else if(action==='select'||action==='reset'||action==='remove'){
  const target=action==='reset'?'':id;
  if((action==='remove'||target!=='')&&!library.entries.some(entry=>entry.id===target))
   throw Error('这套桌宠皮肤已不存在');
  if(action==='remove'){
   library.entries=library.entries.filter(entry=>entry.id!==target);
   if(library.active===target)library.active='';
  }else library.active=target;
  if(existsSync(skinFolder(folder)))atomic(file,JSON.stringify(library));
  if(action==='remove'){
   rmSync(skinFile(folder,target),{force:true});
   rmSync(skinFile(folder,target,'-preview'),{force:true});
   rmSync(skinFile(folder,target,'-idle-extra'),{force:true});
   rmSync(skinFile(folder,target,'-weather'),{force:true});
   for(const kind of weatherAnimationKinds)rmSync(skinFile(folder,target,'-weather-'+kind),{force:true});
  }
 }
 const skins=library.entries.map(entry=>({
  id:entry.id,name:entry.name,image:'/desktop/companion-skins/'+entry.id+'.png',
  ...(existsSync(skinFile(folder,entry.id,'-preview'))?{preview:'/desktop/companion-skins/'+entry.id+'-preview.png'}:{}),
  ...(existsSync(skinFile(folder,entry.id,'-idle-extra'))?{idleExtra:'/desktop/companion-skins/'+entry.id+'-idle-extra.png'}:{}),
  ...(entry.weatherFormat===4?{weatherAnimations:true}:existsSync(skinFile(folder,entry.id,'-weather'))?{weather:'/desktop/companion-skins/'+entry.id+'-weather.png'}:{})
 }));
 return {skin:skins.find(skin=>skin.id===library.active)||null,skins};
}

export function companionSkinAsset(folder,pathname){
 const match=/^\/desktop\/companion-skins\/([0-9a-f]{64})(-preview|-idle-extra|-weather(?:-[a-z-]+)?)?\.png$/.exec(pathname);
 if(!match)return null;
 const suffix=match[2];
 if(suffix?.startsWith('-weather-')&&!weatherAnimationKinds.includes(suffix.slice(9)))return null;
 const library=loadLibrary(folder,path.join(skinFolder(folder),'library.json'));
 if(!library.entries.some(entry=>entry.id===match[1]))return null;
 try{return readFileSync(skinFile(folder,match[1],match[2]))}catch{return null}
}
