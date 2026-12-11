import {readFileSync,writeFileSync,readdirSync,lstatSync} from 'node:fs';
import path from 'node:path';
import {robotPackage} from './robot-format.mjs';
import {maxPluginWebAsset,validPluginWebRoot,pluginWebType,pluginWebBinary} from '../lib/robot-web-files.mjs';

try{
 const dir=path.resolve(process.argv[2]),manifest=JSON.parse(readFileSync(path.join(dir,'manifest.json'),'utf8'));
 const root=manifest.panel?.webRoot,web=validPluginWebRoot(root),files={};
 let count=0,total=0;
 function walk(base,prefix=''){
  for(const item of readdirSync(base)){
   if(++count>128||prefix.split('/').length>8)throw Error('目录过多');
   const file=path.join(base,item),stat=lstatSync(file),name=prefix+item;
   if(stat.isSymbolicLink())throw Error('插件不允许文件链接');
   if(stat.isDirectory()){walk(file,name+'/');continue}
   if(name==='manifest.json')continue;
   const type=pluginWebType(root,name),binary=pluginWebBinary(type);
   total+=binary?Math.ceil(stat.size/3)*4:stat.size;
   if(!stat.isFile()||stat.size>(type?maxPluginWebAsset:262144)||total>(web?1572864:1048576)||Object.keys(files).length>=(web?64:32))throw Error('插件文件数量或大小超限');
   files[name]=readFileSync(file,binary?'base64':'utf8');
  }
 }
 walk(dir);
 const p=robotPackage({...manifest,files});
 writeFileSync(process.argv[3]||p.value.id+'.tprobot',p.text);
 console.log(JSON.stringify({valid:true,id:p.value.id,version:p.value.version,sha256:p.sha256}));
}catch(e){console.error(e.message);process.exitCode=1}
