import {createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {readPluginFolder} from './robot-plugin-host.mjs';
import {descriptorName,extensionPayload,publisherId} from './extension-package.mjs';

const [directory,keyFile]=process.argv.slice(2);
if(!directory||!keyFile)throw Error('用法: node desktop/sign-plugin-panel.mjs 插件目录 Ed25519私钥PEM');
const folder=path.resolve(directory),key=createPrivateKey(readFileSync(keyFile));
if(key.asymmetricKeyType!=='ed25519')throw Error('需要 Ed25519 私钥');
const pkg=readPluginFolder(path.dirname(folder),path.basename(folder));
if(!(pkg.value.panel||pkg.value.privatePanel)||pkg.value.panel?.webRoot)throw Error('此命令用于没有本机服务的控制台插件');
const publicKey=createPublicKey(key),publisher=publisherId(publicKey);
const descriptor={format:'tongpin-panel-package-v1',publisher,plugin:pkg.value.id,service:'',pluginSha:pkg.sha256,archiveSha:'',bytes:0,media:false};
descriptor.signature=sign(null,Buffer.from(extensionPayload(descriptor)),key).toString('base64url');
writeFileSync(path.join(folder,descriptorName),JSON.stringify(descriptor,null,2)+'\n');
console.log(JSON.stringify({[publisher]:publicKey.export({type:'spki',format:'pem'})},null,2));
