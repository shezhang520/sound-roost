import {generateKeyPairSync,createPrivateKey,createPublicKey,diffieHellman,hkdfSync,randomBytes,createCipheriv,createDecipheriv,verify,createHmac} from 'node:crypto';
export const CHUNK=256*1024;
export const previewLimits=Object.freeze({thumb:16*1024,image:240*1024,video:64*1024*1024});
export const previewMime=kind=>kind==='video'?'video/mp4':'image/jpeg';
const jwk=(x,crv='X25519')=>createPublicKey({key:{kty:'OKP',crv,x},format:'jwk'});
export const keyValue=(identity,x)=>JSON.stringify(['tongpin-chat-key-v1',identity,x]);
export function verifyChatKey(identity,bundle){try{return /^[\w-]{43}$/.test(bundle?.key)&&verify(null,Buffer.from(keyValue(identity,bundle.key)),jwk(identity,'Ed25519'),Buffer.from(bundle.signature,'base64url'))}catch{return false}}
export function chatIdentity(vault,id){const identity=vault.identity(id);if(!identity.chat){const pair=generateKeyPairSync('x25519');identity.chat={key:pair.publicKey.export({format:'jwk'}).x,privateKey:pair.privateKey.export({type:'pkcs8',format:'pem'})};vault.vault.save(vault.keys)}return{identity,bundle:{key:identity.chat.key,signature:vault.sign(identity,keyValue(identity.publicKey,identity.chat.key))}}}
function aes(key,iv,data,aad,decrypt=false){const c=decrypt?createDecipheriv('aes-256-gcm',key,iv):createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(aad));if(decrypt)c.setAuthTag(data.subarray(-16));const result=Buffer.concat([c.update(decrypt?data.subarray(0,-16):data),c.final()]);return decrypt?result:Buffer.concat([result,c.getAuthTag()])}
export const messageValue=p=>JSON.stringify(['tongpin-chat-v1',p.clientId,p.sender,p.receiver,p.boxes,p.files]);
export function verifyMessage(p){try{return verify(null,Buffer.from(messageValue(p)),jwk(p.sender,'Ed25519'),Buffer.from(p.signature,'base64url'))}catch{return false}}
export function sealMessage(vault,identity,receiver,bundle,data,files=[],clientId=crypto.randomUUID()){
 if(!verifyChatKey(receiver,bundle))throw Error('好友加密身份校验失败，请刷新好友状态');
 const pair=generateKeyPairSync('x25519'),ephemeral=pair.publicKey.export({format:'jwk'}).x,sender=identity.publicKey,boxes={};
 for(const[target,key]of[[sender,identity.chat.key],[receiver,bundle.key]]){const aad=JSON.stringify([clientId,sender,receiver,target]),secret=diffieHellman({privateKey:pair.privateKey,publicKey:jwk(key)}),shared=hkdfSync('sha256',secret,Buffer.from(clientId),Buffer.from(aad),32),iv=randomBytes(12);boxes[target]={key:ephemeral,iv:iv.toString('base64url'),data:aes(shared,iv,Buffer.from(JSON.stringify(data)),aad).toString('base64url')}}
 const packet={clientId,sender,receiver,boxes,files};packet.signature=vault.sign(identity,messageValue(packet));return packet;
}
export function openMessage(identity,packet){if(!verifyMessage(packet)||![packet.sender,packet.receiver].includes(identity.publicKey))throw Error('私聊消息签名校验失败');const target=identity.publicKey,box=packet.boxes[target],aad=JSON.stringify([packet.clientId,packet.sender,packet.receiver,target]),secret=diffieHellman({privateKey:createPrivateKey(identity.chat.privateKey),publicKey:jwk(box.key)}),shared=hkdfSync('sha256',secret,Buffer.from(packet.clientId),Buffer.from(aad),32);return JSON.parse(aes(shared,Buffer.from(box.iv,'base64url'),Buffer.from(box.data,'base64url'),aad,true).toString())}
export function fileCrypt(key,prefix,id,index,data,decrypt=false){if(!Number.isSafeInteger(index)||index<0||index>=2**32)throw Error('文件分块编号无效');const iv=Buffer.alloc(12);Buffer.from(prefix,'base64url').copy(iv,0);iv.writeUInt32BE(index,8);return aes(Buffer.from(key,'base64url'),iv,data,JSON.stringify(['tongpin-file-v1',id,index]),decrypt)}
export const previewOverhead=28;
export function previewCrypt(key,id,kind,index,data,decrypt=false){
 const encodedKey=createHmac('sha256',Buffer.from(key,'base64url')).update('tongpin-chat-preview-v1:'+kind).digest();
 const nonce=decrypt?data.subarray(0,12):randomBytes(12),aad=JSON.stringify([id,kind,index]);
 return decrypt?aes(encodedKey,nonce,data.subarray(12),aad,true):Buffer.concat([nonce,aes(encodedKey,nonce,data,aad)]);
}
export const fileToken=(secret,user,friend,id)=>createHmac('sha256',secret).update(JSON.stringify([user,friend,id])).digest('hex');
