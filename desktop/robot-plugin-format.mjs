import {createHash} from 'node:crypto';
import {maxPluginWebAsset,validPluginWebRoot,pluginWebType,pluginWebBinary} from '../lib/robot-web-files.mjs';
const safePath=p=>typeof p==='string'&&p.length<120&&/^[a-zA-Z0-9_./-]+\.(js|json|md|txt|html|css)$/i.test(p)&&!p.split('/').some(s=>!s||s==='.'||s==='..'||s.endsWith('.')||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s));
export function pluginPackage(p){
 if(p.format!=='tongpin-plugin-v2'||p.runtime!=='tongpin-worker-v1'||!/^[a-z][a-z0-9.-]{2,79}$/.test(p.id)||p.id.endsWith('.')||p.id.includes('..')||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p.id)||!/^\d+\.\d+\.\d+$/.test(p.version)||typeof p.name!=='string'||!p.name.trim()||p.name.length>24)throw Error('插件清单无效，需要 tongpin-plugin-v2 / tongpin-worker-v1');
 if(!safePath(p.entry)||!p.entry.endsWith('.js'))throw Error('入口必须是包内的 .js 文件');
 const webRoot=p.panel?.webRoot;
 if(webRoot!==undefined&&(!validPluginWebRoot(webRoot)||!p.panel.service))throw Error('完整控制台资源需要已登记的服务与有效目录');
 const files={};if(!p.files||typeof p.files!=='object'||Array.isArray(p.files)||Object.keys(p.files).length>(webRoot?64:32))throw Error('插件资源文件数量超限');
 const baseFiles={};
 for(const key of Object.keys(p.files).sort()){
  const file=p.files[key],type=pluginWebType(webRoot,key);
  if(typeof file!=='string'||key==='manifest.json'||webRoot&&key.startsWith(webRoot+'/')&&!type||!type&&!safePath(key))throw Error('插件文件路径、格式或大小无效');
  if(pluginWebBinary(type)){
   if(file.length>Math.ceil(maxPluginWebAsset/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file)||Buffer.from(file,'base64').byteLength>maxPluginWebAsset)throw Error('插件控制台二进制资源无效');
  }else if(Buffer.byteLength(file)>(type?maxPluginWebAsset:262144))throw Error('插件文件路径、格式或大小无效');
  if(!type)baseFiles[key]=file;
  files[key]=file;
 }
 if(!Object.hasOwn(baseFiles,p.entry)||Object.keys(baseFiles).length>32||Buffer.byteLength(JSON.stringify(baseFiles))>1048576)throw Error('插件缺少入口或总大小超过1MB');
 if(webRoot&&(!Object.hasOwn(files,webRoot+'/index.html')||Buffer.byteLength(JSON.stringify(files))>1572864))throw Error('完整控制台需要 index.html，插件资源最多1.5MB');
 const input=p.permissions||{},permissions={};if(Object.keys(input).some(k=>!['chat','audio','storage','network','services','settings','connector','files','screen','screenAudio','camera'].includes(k)))throw Error('插件请求了宿主不支持的权限');
 for(const key of ['chat','audio','storage','connector','files']){if(input[key]!==undefined&&typeof input[key]!=='boolean')throw Error('权限必须是布尔值');permissions[key]=!!input[key]}
 for(const key of ['screen','camera','screenAudio'])if(input[key]!==undefined){if(typeof input[key]!=='boolean')throw Error('共享权限必须是布尔值');permissions[key]=input[key]}
 if(permissions.screenAudio&&(!permissions.screen||!permissions.connector))throw Error('屏幕共享声音需要屏幕共享与本机扩展权限');
 if(input.network!==undefined&&(!Array.isArray(input.network)||input.network.length>32))throw Error('网络权限最多32个域名');
 if(input.services!==undefined&&(!Array.isArray(input.services)||input.services.length>1||input.services.some(v=>typeof v!=='string'||!/^[a-z][a-z0-9.-]{2,79}$/.test(v))))throw Error('插件请求了未注册的本机服务');
 if(input.settings!==undefined){if(typeof input.settings!=='boolean')throw Error('私密设置权限必须是布尔值');if(input.settings)permissions.settings=true;}
 if(input.services?.length)permissions.services=[...new Set(input.services)];
 permissions.network=[...new Set(input.network||[])].sort();for(const h of permissions.network){if(typeof h!=='string'||h.length>253||!/^\*?\.?[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/i.test(h)||h.includes('..')||h.includes('*')&&!h.startsWith('*.'))throw Error('网络权限需要明确的网站域名或 *.example.com')}
 const commands=(p.commands||[]).map(c=>{if(typeof c!=='string'||!/^![a-z][a-z0-9_-]{0,15}$/i.test(c))throw Error('插件指令说明无效');return c.toLowerCase()});if(commands.length>64)throw Error('指令说明最多64条');
 if(p.messageMode!==undefined&&!['all','commands'].includes(p.messageMode))throw Error('插件消息接收模式无效');
 let privatePanel;
 if(p.privatePanel!==undefined){if(!permissions.settings||!p.privatePanel||typeof p.privatePanel!=='object')throw Error('私密页面需要 settings 权限');const raw=p.privatePanel,fields=raw.fields||[],actions=raw.actions||[];if(!Array.isArray(fields)||fields.length>16||!Array.isArray(actions)||actions.length>8)throw Error('私密设置最多16个字段和8个操作');const keys=new Set();privatePanel={fields:fields.map(f=>{if(!f||!/^[a-z][a-z0-9_]{0,31}$/i.test(f.key)||keys.has(f.key)||!['text','password','checkbox'].includes(f.type)||typeof f.label!=='string'||f.label.length>160)throw Error('私密设置字段无效');keys.add(f.key);return{key:f.key,type:f.type,label:f.label}}),actions:actions.map(f=>{if(!f||!/^[a-z][a-z0-9_]{0,31}$/i.test(f.id)||typeof f.label!=='string'||f.label.length>160)throw Error('私密操作无效');return{id:f.id,label:f.label}})};}
 let panel;if(p.panel!==undefined){const v=p.panel;if(!v||!safePath(v.entry)||!v.entry.endsWith('.html')||!Object.hasOwn(files,v.entry)||!Array.isArray(v.actions)||v.actions.length>32)throw Error('插件页面需要包内HTML和最多32个操作');const seen=new Set();panel={entry:v.entry,title:String(v.title||p.name).slice(0,80),actions:v.actions.map(a=>{if(!a||!/^[a-z][a-z0-9_]{0,31}$/i.test(a.id)||seen.has(a.id)||!['view','request','control','configure'].includes(a.access))throw Error('插件页面操作权限无效');seen.add(a.id);return{id:a.id,access:a.access}})}}
 if(p.panel?.service){if(!permissions.connector||!permissions.services?.includes(p.panel.service))throw Error('完整服务页面需要对应本机服务权限');panel.service=p.panel.service;if(webRoot)panel.webRoot=webRoot}
 const commandAccess={};for(const[k,v]of Object.entries(p.commandAccess||{})){if(!commands.includes(k)||!['view','request','control','configure'].includes(v))throw Error('指令权限声明无效');commandAccess[k]=v}
 const value={format:p.format,runtime:p.runtime,id:p.id,version:p.version,name:p.name.trim(),description:String(p.description||'').slice(0,500),author:String(p.author||'').slice(0,80),license:String(p.license||'').slice(0,80),entry:p.entry,permissions,commands,commandAccess,...(panel?{panel}:{}),...(privatePanel?{privatePanel}:{}),...(p.messageMode?{messageMode:p.messageMode}:{}),files},text=JSON.stringify(value,null,2);return{value,text,sha256:createHash('sha256').update(text).digest('hex')};
}
export function pluginAcceptsMessage(p,text){if(p.messageMode!=='commands')return true;const value=String(text||'').trim().replace(/^！/,'!').toLowerCase();return p.commands.some(c=>{if(!value.startsWith(c))return false;const rest=value.slice(c.length);return!rest||/^\s|^[^a-z_-]|^https?:\/\/|^bv[a-z0-9]{10}/i.test(rest)})}
export const pluginHostAllowed=(p,host)=>p.permissions.network.some(h=>h.startsWith('*.')?host.endsWith(h.slice(1))&&host!==h.slice(2):host===h);
export const pluginManifest=p=>Object.fromEntries(Object.entries(p).filter(([k])=>k!=='files'));
