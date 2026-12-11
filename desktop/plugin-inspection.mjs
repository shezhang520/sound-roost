import {robotPackage} from './robot-format.mjs';
export function inspectPlugin(raw){
 const pack=robotPackage(raw),p=pack.value,code=p.format==='tongpin-plugin-v2';
 const permissions=p.permissions||{},domains=permissions.network||[],warnings=[];
 if(domains.some(v=>v.startsWith('*.')))warnings.push('包含通配网络域名');
 if(code&&p.messageMode!=='commands')warnings.push('可接收频道的普通聊天');
 if(permissions.files)warnings.push('可向频道发送文件和图片（有额度限制）');if(permissions.settings)warnings.push('可读取你填写给此插件的私密设置');
 if(permissions.connector)warnings.push('可调用你明确配对的本机扩展；独立扩展不是受限插件，需单独信任');if(p.panel)warnings.push('包含插件自定义界面，页面脚本在隔离环境运行');
 return{valid:true,id:p.id,name:p.name,version:p.version,sha256:pack.sha256,format:p.format,permissions,domains,files:code?Object.keys(p.files):[],commands:p.commands.map(c=>typeof c==='string'?c:c.prefix),messageMode:p.messageMode||'all',warnings,sandbox:code?'restricted-worker':'declarative',checkedAt:Date.now()};
}
