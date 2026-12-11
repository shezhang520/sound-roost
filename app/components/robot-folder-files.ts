import {maxPluginWebAsset,validPluginWebRoot,pluginWebType,pluginWebBinary} from '../../lib/robot-web-files.mjs';
import {tr as lt} from '../../lib/language.mjs';

const serviceMetadata='service-package.json',serviceArchive='service-runtime.zip';
export function selectedRobotFiles(files:FileList|null){
 return Array.from(files||[]).map(file=>({path:file.webkitRelativePath.split('/').slice(1).join('/'),file}));
}

export async function readRobotFolderFiles(files:{path:string,file:File}[]){
  const manifest=files.find(f=>f.path==='manifest.json');
  if(!manifest||manifest.file.size>262144)throw Error(lt('请选择包含 manifest.json 的插件文件夹'));
  const p=JSON.parse(await manifest.file.text()),root=p.panel?.webRoot,hasWeb=validPluginWebRoot(root),values:Record<string,string>=Object.create(null);
  const metadata=files.find(f=>f.path===serviceMetadata)?.file,archive=files.find(f=>f.path===serviceArchive)?.file;
  if((p.panel||p.privatePanel)&&!metadata)throw Error(lt('私密控制台需要可信发布者签名，请导入完整插件'));
  if(hasWeb&&!archive)throw Error(lt('请导入含网页和服务文件的完整插件'));
  if(metadata&&metadata.size>4096||archive&&(!hasWeb||!metadata||archive.size>64*1024*1024))throw Error(lt('插件服务文件无效'));
  const service=metadata?{metadata:JSON.parse(await metadata.text()),archive}:undefined;
  if(files.length>(hasWeb?67:metadata?34:33))throw Error(lt('插件文件或目录过多'));
  let size=0;
  for(const item of files){
   if(['manifest.json',serviceMetadata,serviceArchive].includes(item.path))continue;
   const type=pluginWebType(root,item.path),binary=pluginWebBinary(type);
   size+=binary?Math.ceil(item.file.size/3)*4:item.file.size;
   if(item.file.size>(type?maxPluginWebAsset:262144)||size>(hasWeb?1572864:1048576))throw Error(lt('插件文件超过大小限制'));
   values[item.path]=binary?await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(item.file);
   }):await item.file.text();
  }
  return {text:JSON.stringify({...p,files:values}),name:String(p.name||lt('代码插件')),service};
 }
