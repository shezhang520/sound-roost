import{randomBytes,createCipheriv,createDecipheriv}from'node:crypto';
import{mkdirSync,readFileSync,writeFileSync,chmodSync,lstatSync}from'node:fs';import path from'node:path';
// Linux has no DPAPI. Protect encrypted data with an owner-only, portable key.
export class LinuxVault{
 constructor(dataDir){mkdirSync(dataDir,{recursive:true,mode:0o700});const file=path.join(dataDir,'.vault-key');try{writeFileSync(file,randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}if(lstatSync(file).isSymbolicLink())throw Error('凭据密钥不能是链接');this.key=readFileSync(file);if(this.key.length!==32)throw Error('凭据密钥格式无效');if(process.platform!=='win32')chmodSync(file,0o600)}
 transform(action,value){if(action==='protect'){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.key,iv),data=Buffer.concat([cipher.update(String(value),'utf8'),cipher.final()]);return JSON.stringify({v:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')})}if(action!=='unprotect')throw Error('不支持的凭据操作');const v=JSON.parse(value);if(v.v!==1)throw Error('凭据格式不兼容');const decipher=createDecipheriv('aes-256-gcm',this.key,Buffer.from(v.iv,'base64'));decipher.setAuthTag(Buffer.from(v.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(v.data,'base64')),decipher.final()]).toString('utf8')}
 read(){return null}save(){throw Error('Linux 服务端不保存客户端登录会话')}clear(){}
}
