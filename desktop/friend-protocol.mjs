import {createHash,createPublicKey,verify} from 'node:crypto';
export const friendCode=key=>{const b=Buffer.from(key,'base64url');if(b.length!==32||b.toString('base64url')!==key)throw Error('身份公钥无效');return 'TF1-'+Buffer.concat([b,createHash('sha256').update(b).digest().subarray(0,4)]).toString('base64url')};
export function friendKey(code){const s=String(code).trim().replace(/^TF1-/i,''),b=Buffer.from(s,'base64url');if(b.length!==36||b.toString('base64url')!==s||!createHash('sha256').update(b.subarray(0,32)).digest().subarray(0,4).equals(b.subarray(32)))throw Error('好友身份码不完整');return b.subarray(0,32).toString('base64url')}
export const signedValue=e=>JSON.stringify([e.publicKey,e.nonce,e.at,e.action,e.data]);
function verificationArgs(e,maxAge){
 friendCode(e.publicKey);
 if(!/^[a-f0-9]{48}$/.test(e.nonce)||!Number.isSafeInteger(e.at)||Math.abs(Date.now()-e.at)>Math.min(240000,Math.max(0,maxAge))||typeof e.action!=='string'||!e.data||typeof e.data!=='object')return null;
 const data=Buffer.from(signedValue(e));
 const key=createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:e.publicKey},format:'jwk'});
 return [null,data,key,Buffer.from(e.signature,'base64url')];
}
export function verifyEnvelope(e,maxAge=60000){
 try{const args=verificationArgs(e,maxAge);return !!args&&verify(...args)}catch{return false}
}
export function verifyEnvelopeInPool(e,maxAge=60000){
 return new Promise(resolve=>{
  try{
   const args=verificationArgs(e,maxAge);
   if(!args){resolve(false);return;}
   verify(...args,(error,valid)=>resolve(!error&&valid));
  }catch{resolve(false);}
 });
}
export function directoryCode(target){return 'TD1-'+Buffer.from(JSON.stringify({address:target.address,port:target.port,fp:target.fp})).toString('base64url')}
export function parseDirectory(code){try{const t=JSON.parse(Buffer.from(String(code).trim().replace(/^TD1-/,''),'base64url'));if(!t.address||t.address.length>253||/[\s\/@?#\\]/.test(t.address)||!Number.isInteger(t.port)||t.port<1||t.port>65535||!/^[A-F0-9]{64}$/i.test(t.fp))throw Error();return{address:t.address,port:t.port,fp:t.fp.toUpperCase()}}catch{throw Error('请填写部署联络服务后生成的完整 TD1- 连接码')}}
