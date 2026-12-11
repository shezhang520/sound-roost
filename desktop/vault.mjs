import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';import {randomBytes} from 'node:crypto';
export class SessionVault{
 constructor(root,dataDir){this.helper=path.join(root,'AccountVault.exe');this.file=path.join(dataDir,'remembered-session.dpapi')}
 transform(action,value){if(!existsSync(this.helper))throw Error('缺少本机登录保护组件，请使用完整客户端');const result=spawnSync(this.helper,[action],{input:value,encoding:'utf8',windowsHide:true,timeout:8000,maxBuffer:256*1024});if(result.status!==0)throw Error('本机登录凭据无法读取或保存，请重新登录');return result.stdout}
 read(){this.readError=null;if(!existsSync(this.file))return null;try{return JSON.parse(this.transform('unprotect',readFileSync(this.file,'utf8')))}catch(e){this.readError=Error('本机登录保护组件暂时无法读取资料。资料仍保留，请重试或重新启动同频。');return null}}
 save(value){if(this.readError)throw this.readError;const bytes=this.transform('protect',JSON.stringify(value)),temp=this.file+'.'+randomBytes(5).toString('hex')+'.tmp';try{writeFileSync(temp,bytes);renameSync(temp,this.file)}catch(e){try{unlinkSync(temp)}catch{}throw e}}
 clear(){try{unlinkSync(this.file);this.readError=null}catch(e){if(e.code!=='ENOENT')throw e}}
}
