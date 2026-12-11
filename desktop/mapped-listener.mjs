import https from 'node:https';
import {readFileSync} from 'node:fs';
import {isIP} from 'node:net';
import path from 'node:path';

export function mapping(value){
 const {port,externalPort}=value;
 if(![port,externalPort].every(n=>Number.isInteger(n)&&n>=1&&n<=65535))
  throw Error('本机端口和映射端口须为 1–65535 的整数');
 const address=String(value.address||'').trim().replace(/^\[([^\[\]]+)\]$/,'$1');
 if(address.length>253||address&&!isIP(address)&&!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(address))
  throw Error('入口只填写 IP 或域名');
 const certificatePath=String(value.certificatePath||'').trim(), keyPath=String(value.keyPath||'').trim();
 if((certificatePath||keyPath)&&![certificatePath,keyPath].every(v=>path.isAbsolute(v)&&!v.includes('\0')))
  throw Error('请同时填写证书和私钥的绝对路径');
 return {port,externalPort,address:address.toLowerCase(),certificatePath,keyPath};
}

export function tlsOptions(service,settings){
 return {minVersion:'TLSv1.2',cert:settings.certificatePath?readFileSync(settings.certificatePath):service.cert,
  key:settings.keyPath?readFileSync(settings.keyPath):service.key};
}

export function mappedURL(settings,fallback='127.0.0.1'){
 const address=settings.address||fallback,host=isIP(address)===6?'['+address+']':address;
 return new URL('https://'+host+':'+(settings.address?settings.externalPort:settings.port)).origin;
}

export function localOrigins(service,settings){
 return new Set(['127.0.0.1','localhost',...service.localAddresses()].map(address=>new URL('https://'+address+':'+settings.port).origin));
}

export async function listenHTTPS(port,credentials,handle){
 const server=https.createServer(credentials,handle);
 server.requestTimeout=30000;
 server.headersTimeout=10000;
 await new Promise((resolve,reject)=>{
  const failed=error=>reject(Error(error.code==='EADDRINUSE'?'TCP '+port+' 已被其他程序占用':error.message));
  server.once('error',failed);
  server.listen(port,'0.0.0.0',()=>{server.off('error',failed);resolve();});
 });
 return server;
}

export function stopListener(server,force=false){
 if(!server)return Promise.resolve();
 const stopped=new Promise(resolve=>server.close(resolve));
 if(force)server.closeAllConnections();
 return stopped;
}
