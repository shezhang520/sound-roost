import path from 'node:path';
import {createHash} from 'node:crypto';
import {SessionVault} from './vault.mjs';
import {localUser} from './accounts.mjs';

// Updating is a continuation of the current session, not a manual sign-out.
// Keep an encrypted, short-lived, single-use handoff even when persistent login
// is disabled. The database remains authoritative for expiry and revocation.
export class UpdateLogin{
 constructor(service){this.s=service;this.vault=new SessionVault(service.root,service.dataDir);this.vault.file=path.join(service.dataDir,'update-session.dpapi')}
 valid(value){const token=String(value?.jars?.local||'').match(/(?:^|;\s*)tp_session=([^;]+)/)?.[1];return token&&this.s.db.prepare('SELECT user_id FROM sessions WHERE token=? AND expires>?').get(createHash('sha256').update(token).digest('hex'),Date.now())?.user_id===value.user}
 async prepare(version){const user=await localUser(this.s);this.vault.clear();if(!user)return;this.s.saveLogin();this.vault.save({version,user:user.id,expires:Date.now()+300000,remember:!!this.s.remember,jars:Object.fromEntries(this.s.jars),remoteOwners:this.s.remoteOwners,online:this.s.online?.session||null,target:this.s.target?Object.fromEntries(['address','port','fp','code','transport','serverHosted','mainService'].map(k=>[k,this.s.target[k]])):null});}
 take(version){const value=this.vault.read();if(this.vault.readError)return null;if(!value)return null;if(!Number.isSafeInteger(value.expires)||value.expires<Date.now()||value.expires>Date.now()+300000||!this.valid(value)){this.vault.clear();return null}if(value.version!==version)return null;this.vault.clear();return value}
 clear(){this.vault.clear()}
}
