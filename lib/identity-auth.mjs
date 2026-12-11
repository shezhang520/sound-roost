// A host-specific, single-use challenge proves possession of a client identity key.
// The mailbox is never used to claim an existing account, and passwords never cross this hop.
export async function identityAuth({path,request,body,db,config,user,now,json,fail,rate,digest,hex,cookie,clean}){
 if(!['auth/identity/challenge','auth/identity'].includes(path)||request.method!=='POST')return null;
 if(!config.invite?.fp)fail('此服务器尚未提供自动身份连接，请升级房主软件',409);
 const key=String(body.publicKey||''),code=clean(body.code,64).toUpperCase();
 if(!/^[A-Za-z0-9_-]{43}$/.test(key)||!/^(?:[A-F0-9]{10}|[A-F0-9]{32})$/.test(code))fail('身份连接格式无效');
 const requireIdentity=()=>{if(config.identityBlocked?.(key))fail('此服务器账号已被管理员删除',403)};
 requireIdentity();
 await rate(db,'identity-burst:'+clean(request.headers.get('cf-connecting-ip')||'local',100),180,60000);
 const room=await db.prepare("SELECT id,network_mode FROM rooms WHERE code=? AND status='active'").bind(code).first();
 if(!room)fail('频道不存在或已停止',404);
 if(room.network_mode==='lan'&&config.localNetwork===false)fail('此频道仅限局域网连接',403);
 if(path==='auth/identity/challenge'){
  await db.prepare('DELETE FROM login_challenges WHERE expires<?').bind(now).run();
  const nonce=hex(crypto.getRandomValues(new Uint8Array(24))),expires=now+60000,audience=config.invite.fp;
  await db.prepare('INSERT INTO login_challenges(nonce,public_key,code,audience,expires) VALUES(?,?,?,?,?)').bind(nonce,key,code,audience,expires).run();
  return json({challenge:JSON.stringify({protocol:'tongpin-identity-v1',nonce,publicKey:key,code,audience,expires})});
 }
 const nonce=String(body.nonce||''),challenge=await db.prepare('SELECT * FROM login_challenges WHERE nonce=? AND public_key=? AND code=? AND expires>?').bind(nonce,key,code,now).first();
 if(!challenge)fail('身份验证已过期，请重新连接',401);
 const name=clean(body.name,24),avatar=String(body.avatar||''),signature=String(body.signature||'');
 if(!name||avatar.length>40000||avatar&&!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(avatar)||!/^[A-Za-z0-9_-]{86}$/.test(signature))fail('身份资料格式无效');
 const signed=JSON.stringify({protocol:'tongpin-identity-v1',nonce,publicKey:key,code,audience:challenge.audience,expires:challenge.expires});
 const bytes=v=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 let valid=false;try{const publicKey=await crypto.subtle.importKey('raw',bytes(key),{name:'Ed25519'},false,['verify']);valid=await crypto.subtle.verify('Ed25519',publicKey,bytes(signature),new TextEncoder().encode(JSON.stringify([signed,name,avatar])))}catch{}
 if(!valid)fail('身份签名校验失败',401);
 requireIdentity();
 const consumed=await db.prepare('DELETE FROM login_challenges WHERE nonce=? RETURNING nonce').bind(nonce).first();if(!consumed)fail('此身份验证已使用，请重试',401);
 let mapped=await db.prepare('SELECT u.id,u.name,u.email,u.avatar FROM users u JOIN login_identities i ON i.user_id=u.id WHERE i.public_key=?').bind(key).first();
 if(!mapped){
  if(body.link&&user)mapped=user;
  else{
   mapped={id:crypto.randomUUID(),name,avatar,email:(await digest(key))+'@identity.tongpin.invalid'};
   requireIdentity();
   await db.prepare('INSERT INTO users(id,email,name,salt,hash,avatar) VALUES(?,?,?,?,?,?)').bind(mapped.id,mapped.email,name,crypto.randomUUID(),hex(crypto.getRandomValues(new Uint8Array(32))),avatar).run();
  }
  requireIdentity();
  await db.prepare('INSERT INTO login_identities(public_key,user_id,created) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?) ON CONFLICT(public_key) DO NOTHING').bind(key,mapped.id,now,mapped.id).run();
  mapped=await db.prepare('SELECT u.id,u.name,u.email,u.avatar FROM users u JOIN login_identities i ON i.user_id=u.id WHERE i.public_key=?').bind(key).first();
 }
 if(!mapped)fail('此服务器账号已被管理员删除',403);
 // Profile updates apply only after the key has been verified for this account.
 await db.prepare('UPDATE users SET name=?,avatar=? WHERE id=?').bind(name,avatar,mapped.id).run();
 const raw=hex(crypto.getRandomValues(new Uint8Array(32)));
 const hash=await digest(raw);requireIdentity();
 await db.prepare('INSERT INTO sessions(token,user_id,expires) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?)').bind(hash,mapped.id,now+2592000000,mapped.id).run();
 return json({user:{...mapped,name,avatar}},200,{'Set-Cookie':cookie(raw)});
}
