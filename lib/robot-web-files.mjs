const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',webmanifest:'application/manifest+json',svg:'image/svg+xml',png:'image/png',ico:'image/x-icon',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',woff2:'font/woff2'};
export const maxPluginWebAsset=524288;
export const validPluginWebRoot=root=>typeof root==='string'&&/^[a-z][a-z0-9_-]{0,31}$/.test(root);
export function pluginWebType(root,name){
 if(!validPluginWebRoot(root)||typeof name!=='string'||name.length>=120||!name.startsWith(root+'/')||!/^[a-zA-Z0-9_./-]+$/.test(name)||name.split('/').some(part=>!part||part==='.'||part==='..'||part.endsWith('.')||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)))return '';
 const extension=name.split('.').at(-1).toLowerCase();
 return Object.hasOwn(types,extension)?types[extension]:'';
}
export const pluginWebBinary=type=>!!type&&!type.startsWith('text/')&&!['image/svg+xml','application/json; charset=utf-8','application/manifest+json'].includes(type);
