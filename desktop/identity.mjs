import path from 'node:path';
import {SessionVault} from './vault.mjs';
import {generateKeyPairSync,createPrivateKey,sign} from 'node:crypto';
export class IdentityVault{
 constructor(root,dataDir){this.vault=new SessionVault(root,dataDir);this.vault.file=path.join(dataDir,'account-identities.dpapi');this.keys=this.vault.read()||{}}
 install(id,identity){if(this.vault.readError)throw this.vault.readError;const old=this.keys[id];if(old&&old.publicKey!==identity.publicKey)throw Error('在线账号身份已更改');if(old?.privateKey===identity.privateKey&&old.chat?.key===identity.chat.key)return;const next={...this.keys,[id]:identity};this.vault.save(next);this.keys=next}
 identity(id){if(this.vault.readError){const value=this.vault.read();if(this.vault.readError)throw this.vault.readError;this.keys=value||{}}if(!this.keys[id]){const pair=generateKeyPairSync('ed25519'),pub=pair.publicKey.export({format:'jwk'}),next={...this.keys,[id]:{publicKey:pub.x,privateKey:pair.privateKey.export({type:'pkcs8',format:'pem'})}};this.vault.save(next);this.keys=next}return this.keys[id]}
 sign(identity,value){return sign(null,Buffer.from(value),createPrivateKey(identity.privateKey)).toString('base64url')}
}
