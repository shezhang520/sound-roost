import {pluginWebType,pluginWebBinary} from '../lib/robot-web-files.mjs';

const invalid=(message,status)=>Object.assign(Error(message),{status});
export function pluginConsoleAsset(plugin,payload){
 const {path,method='GET'}=payload||{};
 if(typeof path!=='string'||!path.startsWith('/')||path.startsWith('//')||path.length>4096)throw invalid('控制台请求无效',400);
 const pathname=path.split('?')[0];
 if(pathname.startsWith('/api/'))return null;
 if(!['GET','HEAD'].includes(method)||!/^[a-z0-9_./-]+$/i.test(pathname)||pathname.split('/').some(part=>part==='.'||part==='..'))throw invalid('控制台资源路径无效',400);
 const root=plugin.panel.webRoot;
 let name=root+pathname;
 if(!Object.hasOwn(plugin.files,name)&&!pathname.includes('.')&&!pathname.startsWith('/assets/'))name=root+'/index.html';
 const type=pluginWebType(root,name);
 if(!type||!Object.hasOwn(plugin.files,name))throw invalid('控制台资源不存在',404);
 const body=method==='HEAD'?'':pluginWebBinary(type)?plugin.files[name]:Buffer.from(plugin.files[name]).toString('base64');
 return {status:200,contentType:type,body};
}
