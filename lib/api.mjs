import {DEFAULT_FILE_QUOTA,DEFAULT_UPLOAD_KBPS,requireFileQuota,requireUploadRate} from './channel-storage.mjs';
import {watchAddress} from './watch-policy.mjs';
import {bilibiliEmbedError,bilibiliMaxSeconds,bilibiliStartDelay,bilibiliVideo} from './watch-bilibili.mjs';
import {announcementAPI} from './announcements.mjs';
import {roomCapacity} from './room-capacity.mjs';
import {identityAuth} from './identity-auth.mjs';
import {channelActivity,channelGroup,groupsAPI,readChannelChat,groupAllows,readableGroup,TEXT_ONLY_GROUP} from './channel-groups.mjs';
import {channelTasks} from './channel-tasks.mjs';
import {channelMembers,memberCountsSQL,removeChannelMember} from './channel-members.mjs';
import {admitMove,moveMember,moveTicket,pendingMove} from './channel-moves.mjs';
import {liveViewRequest} from './media-quality.mjs';
import {ALL_MEMBERS_ID,decodeChat} from './chat-format.mjs';
import {chatResponsePage} from './chat-response-page.mjs';
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function password(value,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(value),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256))}
const equal=(a,b)=>{let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0};
const clean=(v,n)=>String(v??'').trim().slice(0,n);
async function rate(db,key,max,ms){const now=Date.now();const row=await db.prepare('INSERT INTO limits(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<? THEN 1 ELSE count+1 END, expires=CASE WHEN expires<? THEN ? ELSE expires END RETURNING count').bind(key,now+ms,now,now,now+ms).first();if(row.count>max)fail('操作有点频繁，请稍后重试',429)}
export function roomRemovalStatements(db,roomId){
 return [db.prepare('DELETE FROM channel_task_checks WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM channel_tasks WHERE room_id=?').bind(roomId),
     db.prepare('DELETE FROM robot_policies WHERE room_id=? OR room_id IN (SELECT id FROM channel_groups WHERE room_id=?)').bind(roomId,roomId),
     db.prepare('DELETE FROM server_robot_bindings WHERE room_id=? OR room_id IN (SELECT id FROM channel_groups WHERE room_id=?)').bind(roomId,roomId),
     db.prepare('DELETE FROM room_robots WHERE room_id=? OR room_id IN (SELECT id FROM channel_groups WHERE room_id=?)').bind(roomId,roomId),
     db.prepare('DELETE FROM channel_group_access WHERE group_id IN (SELECT id FROM channel_groups WHERE room_id=?)').bind(roomId),db.prepare('DELETE FROM channel_group_reads WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM channel_groups WHERE room_id=?').bind(roomId),
     db.prepare('DELETE FROM peers WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM events WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM members WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM rooms WHERE id=?').bind(roomId),db.prepare('DELETE FROM room_blocks WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM attachments WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM channel_storage WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM moderation_audit WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM channel_announcements WHERE room_id=?').bind(roomId),db.prepare('DELETE FROM announcement_reads WHERE room_id=?').bind(roomId)];
}
export async function handle(request,db,config={}){
 try{
  if(!db)return json({error:'数据库尚未连接'},503);
  const url=new URL(request.url),path=url.pathname.replace(/^\/api\//,''),now=Date.now();
  let body={};
  if(request.method!=='GET'){
   if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)fail('请求来源不匹配',403);
   if(!request.headers.get('Content-Type')?.includes('application/json'))fail('需要 JSON 请求');
   const raw=await request.text();if(raw.length>50000)fail('内容过长',413);
   try{body=JSON.parse(raw||'{}')}catch{fail('请求内容有误')}
  }
  const token=request.headers.get('Cookie')?.match(/(?:^|;\s*)tp_session=([^;]+)/)?.[1];
  const user=token?await db.prepare('SELECT u.id,u.name,u.email,u.avatar FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?').bind(await digest(token),now).first():null;
  const cookie=t=>'tp_session='+t+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000'+(url.protocol==='https:'?'; Secure':'');
  if(path==='auth/me'&&request.method==='GET'){let renewed;if(user)renewed=await db.prepare('UPDATE sessions SET expires=? WHERE token=? AND expires>? AND expires<?').bind(now+2592000000,await digest(token),now,now+604800000).run();return json({user,identityKeys:user?(await db.prepare('SELECT public_key FROM login_identities WHERE user_id=?').bind(user.id).all()).results.map(row=>row.public_key):[]},200,(renewed?.changes||renewed?.meta?.changes)?{'Set-Cookie':cookie(token)}:{});}
   const identityResponse=await identityAuth({path,request,body,db,config,user,now,json,fail,rate,digest,hex,cookie,clean});if(identityResponse)return identityResponse;
  if(path==='auth/recover'&&request.method==='POST'){
   await rate(db,'recover:'+clean(request.headers.get('cf-connecting-ip')||'local',100),8,900000);
   const email=clean(body.email,200).toLowerCase(),recovery=String(body.recovery||'').replace(/[\s-]/g,'').toUpperCase(),pass=String(body.password??'');if(!pass.length)fail('请输入新密码');
   const row=await db.prepare('SELECT * FROM users WHERE email=?').bind(email).first();const hashed=await digest(recovery);if(!row?.recovery_hash||!equal(hashed,row.recovery_hash))fail('邮箱或恢复码不正确',400);
   const salt=crypto.randomUUID(),newCode=hex(crypto.getRandomValues(new Uint8Array(20))).toUpperCase();
   const change=await db.prepare('UPDATE users SET salt=?,hash=?,recovery_hash=? WHERE id=? AND recovery_hash=? RETURNING id').bind(salt,await password(pass,salt),await digest(newCode),row.id,hashed).first();if(!change)fail('恢复码已使用，请使用最新恢复码');
   await db.batch([db.prepare('DELETE FROM sessions WHERE user_id=?').bind(row.id),db.prepare('DELETE FROM peers WHERE user_id=?').bind(row.id)]);return json({ok:true,recoveryCode:newCode.match(/.{1,8}/g).join('-')});
  }
  if(['auth/register','auth/login'].includes(path)&&request.method==='POST'){
   await rate(db,'auth-burst:'+clean(request.headers.get('cf-connecting-ip')||'local',100),180,60000);
   const email=clean(body.email,200).toLowerCase(),pass=String(body.password||'');
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('请输入有效的邮箱');
   if(!pass.length)fail('请输入密码');
   let account,recoveryCode;
   if(path==='auth/register'){
    const name=clean(body.name,24);if(!name)fail('给自己取个昵称吧');
    if(await db.prepare('SELECT id FROM users WHERE email=?').bind(email).first())fail('这个邮箱已经注册了，请登录',409);
    const salt=crypto.randomUUID();recoveryCode=hex(crypto.getRandomValues(new Uint8Array(20))).toUpperCase();account={id:crypto.randomUUID(),email,name};
    await db.prepare('INSERT INTO users(id,email,name,salt,hash,recovery_hash) VALUES(?,?,?,?,?,?)').bind(account.id,email,name,salt,await password(pass,salt),await digest(recoveryCode)).run();
   }else{
    const row=await db.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
    const test=await password(pass,row?.salt||'missing-account');
    if(!row||!equal(test,row.hash)){await rate(db,'auth-fail:'+clean(request.headers.get('cf-connecting-ip')||'local',100)+':'+email,8,300000);fail('邮箱或密码不正确',401)}
     await db.prepare('DELETE FROM limits WHERE key=?').bind('auth-fail:'+clean(request.headers.get('cf-connecting-ip')||'local',100)+':'+email).run();
    account={id:row.id,name:row.name,email:row.email,avatar:row.avatar};
   }
   const raw=hex(crypto.getRandomValues(new Uint8Array(32)));
   await db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').bind(await digest(raw),account.id,now+2592000000).run();
   return json({user:account,...(recoveryCode?{recoveryCode:recoveryCode.match(/.{1,8}/g).join('-')}:{})},200,{'Set-Cookie':cookie(raw)});
  }
  if(!user)fail('请先登录',401);
  if(path==='auth/password'&&request.method==='POST'){
    await rate(db,'password-change:'+user.id,12,600000);const pass=String(body.password??'');if(!pass.length)fail('请输入新密码');const salt=crypto.randomUUID(),raw=hex(crypto.getRandomValues(new Uint8Array(32)));await db.batch([db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').bind(salt,await password(pass,salt),user.id),db.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id),db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').bind(await digest(raw),user.id,now+2592000000)]);return json({ok:true,user},200,{'Set-Cookie':cookie(raw)});
   }
   if(path==='auth/name'&&request.method==='POST'){await rate(db,'profile-name:'+user.id,20,600000);const name=String(body.name??'').trim();if(!name||name.length>24||/[\x00-\x1f\x7f]/.test(name))fail('用户名需为 1–24 字，不能含换行或控制字符');await db.prepare('UPDATE users SET name=? WHERE id=?').bind(name,user.id).run();return json({user:{...user,name}})}
  if(path==='auth/avatar'&&request.method==='POST'){const avatar=String(body.avatar||'');if(avatar.length>40000||avatar&&!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(avatar))fail('请使用小于 30KB 的 PNG、JPG 或 WebP 头像');await db.prepare('UPDATE users SET avatar=? WHERE id=?').bind(avatar,user.id).run();return json({user:{...user,avatar}})}
  if(path==='auth/recovery-code'&&request.method==='POST'){
   await rate(db,'recovery-code:'+user.id,8,900000);
   const row=await db.prepare('SELECT * FROM users WHERE id=?').bind(user.id).first();if(!equal(await password(String(body.password??''),row.salt),row.hash))fail('当前密码不正确',403);
   const code=hex(crypto.getRandomValues(new Uint8Array(20))).toUpperCase();await db.prepare('UPDATE users SET recovery_hash=? WHERE id=?').bind(await digest(code),user.id).run();return json({recoveryCode:code.match(/.{1,8}/g).join('-')});
  }
  if(path==='auth/logout' &&request.method==='POST'){
   await db.prepare('DELETE FROM peers WHERE user_id=?').bind(user.id).run();if(token)await db.prepare('DELETE FROM sessions WHERE token=?').bind(await digest(token)).run();
   return json({ok:true},200,{'Set-Cookie':'tp_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'});
  }
  if(path==='config'&&request.method==='GET'){
   let extra=[];try{extra=JSON.parse(config.TURN_ICE_SERVERS||'[]')}catch{}
   return json({channelGroups:1,roomCapacityEdit:true,iceServers:[{urls:'stun:stun.cloudflare.com:3478'},...extra],hasTurn:extra.some(x=>JSON.stringify(x.urls).includes('turn:')||JSON.stringify(x.urls).includes('turns:')),maxPeers:0});
  }
  if(path==='rooms'&&request.method==='GET'){
   const rows=await db.prepare(`SELECT r.*, ${memberCountsSQL} FROM rooms r JOIN members m ON m.room_id=r.id WHERE m.user_id=? ORDER BY m.joined DESC`).bind(now-65000,user.id).all();
   return json({rooms:await Promise.all(rows.results.filter(r=>r.network_mode!=='lan'||config.localNetwork!==false).map(async r=>({...r,watch:undefined,unread:r.status==='active'?await channelActivity(db,r.id,user.id):0})))});
  }
  if(path==='rooms/invite'&&request.method==='GET'){
   const room=await db.prepare('SELECT r.* FROM rooms r JOIN members m ON m.room_id=r.id WHERE r.code=? AND m.user_id=?').bind(clean(url.searchParams.get('code'),64).toUpperCase(),user.id).first();
   if(!room)fail('你还没有加入这个频道',403);if(room.status!=='active')fail('频道已停止，请先重新启用',410);
   const scope=url.searchParams.get('scope'),selectedAddress=url.searchParams.get('address');
   const scoped=config.roomInvite?.(room,scope,selectedAddress);
   if(scoped)return json({invite:scoped});
   if(scope==='lan'){const address=selectedAddress||config.inviteLAN?.addresses?.[0];if(!config.inviteLAN?.addresses?.includes(address))fail('请选择服务器当前的局域网或虚拟网卡地址');return json({invite:{address,port:config.inviteLAN.port,fp:config.invite.fp,code:room.code}})}
   if(room.network_mode==='lan')fail('局域网频道请向创建者获取局域网邀请',403);
   if(room.network_mode==='p2p'){
    const entry=config.p2pInvite?.(room)??config.autoInvite;
    if(!entry)fail('房主还没有启用 P2P 线路，请向房主获取邀请码');
    return json({invite:{...entry,fp:config.invite.fp,code:room.code}});
   }
   if(!config.invite?.address||!config.invite?.fp)fail('服务器尚未设置映射入口，请联系管理员');
   return json({invite:{...config.invite,code:room.code}});
  }
  if(request.method==='POST')await rate(db,'write:'+user.id,240,60000);
  if(path==='rooms'&&request.method==='POST'){
   const name=clean(body.name,40),topic=clean(body.topic,100)||'随时进来，随意聊聊';if(!name)fail('请输入房间名称');
   if(config.serverHosted){const total=await db.prepare('SELECT COUNT(*) n FROM rooms WHERE owner=?').bind(user.id).first();if(total.n>=30)fail('你已经创建了 30 个频道，请删除不再使用的频道',409)}
   const network_mode=!config.serverHosted&&['lan','p2p'].includes(body.network_mode)?body.network_mode:'portmap';
   const max_members=body.max_members===undefined?6:roomCapacity(body.max_members);
   const room={status:'active',network_mode,max_members,id:crypto.randomUUID(),code:hex(crypto.getRandomValues(new Uint8Array(16))).toUpperCase(),name,topic,owner:user.id,created:now};
   const statements=[db.prepare('INSERT INTO rooms(id,code,name,topic,owner,created,status,network_mode,max_members) VALUES(?,?,?,?,?,?,?,?,?)').bind(room.id,room.code,name,topic,user.id,now,'active',network_mode,max_members),db.prepare('INSERT INTO members(user_id,room_id,joined) VALUES(?,?,?)').bind(user.id,room.id,now)];
   if(config.roomStorage){
    const quota=body.fileQuotaBytes===undefined?DEFAULT_FILE_QUOTA:requireFileQuota(body.fileQuotaBytes);
    const origin=config.serverHosted?'host':config.allowFileHostSettings&&body.fileOrigin==='host'?'host':'sender';
    const upload=body.fileUploadKBps===undefined?DEFAULT_UPLOAD_KBPS:requireUploadRate(body.fileUploadKBps);
    statements.push(db.prepare('INSERT INTO channel_storage(room_id,file_quota,file_origin,upload_kbps) VALUES(?,?,?,?)').bind(room.id,quota,origin,upload));
   }
   const hostMapping=network_mode==='portmap'?config.hostMapping:null;
   if(hostMapping)statements.push(db.prepare('INSERT INTO local_channel_ports (room_id,port,external_port,udp_port,external_udp_port) VALUES (?,?,?,?,?)').bind(room.id,hostMapping.port,hostMapping.externalPort,hostMapping.udpPort??null,hostMapping.externalUDPPort??null));
   await db.batch(statements);
   return json({room:{...room,...(hostMapping?{hostMapping}:{})}});
  }
  if(path==='rooms/join'&&request.method==='POST'){
   const code=clean(body.code,200).split('invite=')[1]?.split('&')[0]||clean(body.code,64);
   const room=await db.prepare('SELECT * FROM rooms WHERE code=?').bind(code.toUpperCase()).first();const joined=room&&await db.prepare('SELECT 1 FROM members WHERE room_id=? AND user_id=?').bind(room.id,user.id).first();if(!joined)await rate(db,'join:'+user.id,25,600000);if(!room)fail('频道不存在或已被删除',404);
   if(config.wrongRoomEndpoint?.(room.id))return json({error:'频道已更换端口，请使用该频道最新的邀请码',code:'ROOM_ENDPOINT_CHANGED'},409);
   if(room.network_mode==='lan'&&config.localNetwork===false)fail('这个频道仅限房主所在局域网；异地请房主创建端口映射频道或先使用组网工具',403);
   if(room.status!=='active')fail('这个频道已停止，请联系房主重新启用',410);
   const membership=db.prepare("INSERT OR IGNORE INTO members(user_id,room_id,joined) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM rooms WHERE id=? AND status='active') AND EXISTS(SELECT 1 FROM users WHERE id=?) AND NOT EXISTS(SELECT 1 FROM room_blocks WHERE room_id=? AND user_id=? AND expires>?)").bind(user.id,room.id,now,room.id,user.id,room.id,user.id,now);
   if(!joined){
    const result=await db.batch([membership,db.prepare("INSERT OR IGNORE INTO channel_group_reads(room_id,user_id,group_id,through_id) SELECT e.room_id,?,e.group_id,MAX(e.id) FROM events e JOIN members m ON m.room_id=e.room_id AND m.user_id=? WHERE e.room_id=? AND e.type='message' GROUP BY e.group_id").bind(user.id,user.id,room.id)]);
    if(!(result[0].meta?.changes??result[0].changes)&&!await db.prepare('SELECT 1 FROM members WHERE user_id=? AND room_id=?').bind(user.id,room.id).first()){
     const block=await db.prepare('SELECT 1 FROM room_blocks WHERE room_id=? AND user_id=? AND expires>?').bind(room.id,user.id,now).first();
     return block?json({error:'你已被管理员移出频道，请稍后使用邀请码重新加入',code:'PEER_KICKED'},403):json({error:'频道暂不可加入',code:'ROOM_UNAVAILABLE'},410);
    }
   }
   return json({room});
  }
  const activity=path==='room/activity'&&request.method==='GET';
  const roomId=activity?(await db.prepare('SELECT id FROM rooms WHERE code=?').bind(clean(url.searchParams.get('code'),64).toUpperCase()).first())?.id:url.searchParams.get('room')||body.room;
  if(!roomId&&!activity)fail('找不到这个操作',404);
  const room=roomId&&await db.prepare(`SELECT r.*,m.role member_role,m.media_locks,m.media_revision${activity?',m.joined member_joined':''} FROM rooms r JOIN members m ON r.id=m.room_id WHERE r.id=? AND m.user_id=?`).bind(roomId,user.id).first();
  if(!room)return json({error:'频道已删除或你已不在频道中',code:activity?'ROOM_MEMBERSHIP_REMOVED':'ROOM_UNAVAILABLE'},410);
  if(config.wrongRoomEndpoint?.(room.id))return json({error:'频道已更换端口，请使用该频道最新的邀请码',code:'ROOM_ENDPOINT_CHANGED'},409);
  if(path==='room/storage'&&config.roomStorage&&['GET','POST'].includes(request.method)){
   if(room.network_mode==='lan'&&config.localNetwork===false)fail('此频道仅限局域网访问',403);
   const owner=room.owner===user.id;
   if(request.method==='POST'&&!owner)fail('只有房主可以更改频道保存方式',403);
   const options=request.method==='POST'?{mode:body.mode,chatDays:body.chatDays,fileQuotaBytes:body.fileQuotaBytes,fileUploadKBps:body.fileUploadKBps,fileOrigin:body.fileOrigin,archiveCode:body.archiveCode,...(config.allowFileHostSettings?{fileLocalPath:body.fileLocalPath}:{})}:undefined;
   return json(await config.roomStorage(room.id,options,owner&&config.allowFileHostSettings));
  }
  if(path==='room/membership/leave'&&request.method==='POST')return json(await removeChannelMember({db,room,user,body,action:'leave',now}));
  if(activity){
   if(room.network_mode==='lan'&&config.localNetwork===false)fail('此频道仅限局域网访问',403);
   const counts=await db.prepare(`SELECT ${memberCountsSQL} FROM rooms r WHERE r.id=?`).bind(now-65000,roomId).first();
   const inbox=url.searchParams.get('inbox')==='1';
   const mentionsSince=Math.max(Number(url.searchParams.get('mentionsSince'))||0,now-90*86400000);
   const departureNotices=inbox?(await db.prepare(`SELECT e.id,e.created,e.data FROM events e
    JOIN members m ON m.room_id=e.room_id AND m.user_id=? WHERE e.room_id=? AND e.type='membership-notice'
    AND e.user_id<>m.user_id AND e.created>=MAX(m.joined,?) ORDER BY e.id DESC LIMIT 50`).bind(user.id,roomId,now-90*86400000).all()).results
    .map(e=>({id:e.id,at:e.created,...JSON.parse(e.data)})):undefined;
   const mentionNotices=inbox&&room.status==='active'?(await db.prepare(`WITH candidates AS (
    SELECT id FROM events WHERE room_id=? AND type='message' AND user_id<>? AND created>=? AND instr(data,?)>0
    UNION
    SELECT id FROM events WHERE room_id=? AND type='message' AND user_id<>? AND created>=? AND json_extract(data,'$.mentionAll')=1
   )
   SELECT e.id,e.created,e.user_id,e.group_id,e.data,u.name
   FROM candidates c JOIN events e ON e.id=c.id JOIN users u ON u.id=e.user_id JOIN members m ON m.room_id=e.room_id AND m.user_id=?
   LEFT JOIN channel_group_reads seen ON seen.room_id=e.room_id AND seen.user_id=m.user_id AND seen.group_id=e.group_id
   WHERE (e.id>COALESCE(seen.through_id,0) OR json_extract(e.data,'$.mentionAll')=1)
    AND ${readableGroup('e.group_id','m.room_id','m.user_id','m.role','?')}
   ORDER BY e.id DESC LIMIT 50`).bind(
    roomId,user.id,Math.max(room.member_joined,now-90*86400000),'(tongpin://member/'+user.id+')',
    roomId,user.id,Math.max(room.member_joined,mentionsSince),user.id,room.owner).all()).results
    .map(e=>({...e,data:JSON.parse(e.data)})):undefined;
   return json({room:{...room,...counts,watch:undefined,member_joined:undefined},unread:room.status==='active'?await channelActivity(db,roomId,user.id):0,departureNotices,mentionNotices,inboxAccount:inbox?user.id:undefined,mentionsChecked:inbox?now:undefined});
  }
  if(path==='room/groups'||path==='room/chat-read'||path==='room/announcement'||path==='room/tasks'||path==='room/members'||path==='room/mark-read'||path==='room/remove-member'){
   if(room.status!=='active')fail('频道已停止',410);
   if(room.network_mode==='lan'&&config.localNetwork===false)fail('此频道仅限局域网访问',403);
   if(path==='room/groups')return json(await groupsAPI({db,room,user,body,method:request.method,now}));
   if(path==='room/tasks'){
    const group=await channelGroup(db,roomId,'announcement',request.method==='GET'?url.searchParams.get('group'):body.group,user);
    return json(await channelTasks({db,room,group,user,method:request.method,body,now}));
   }
   if(path==='room/members'&&request.method==='GET')return json(await channelMembers(db,room,user,url.searchParams,now,!!config.groupMove));
   if(path==='room/remove-member'&&request.method==='POST')return json(await removeChannelMember({db,room,user,body,action:'remove',now}));
   if(path==='room/mark-read'&&request.method==='POST'){
    await db.batch([
     db.prepare(`INSERT INTO channel_group_reads(room_id,user_id,group_id,through_id) SELECT e.room_id,m.user_id,e.group_id,MAX(e.id) FROM events e JOIN rooms r ON r.id=e.room_id JOIN members m ON m.room_id=r.id WHERE e.room_id=? AND m.user_id=? AND e.type='message' AND ${readableGroup('e.group_id','r.id','m.user_id','m.role','r.owner')} GROUP BY e.group_id ON CONFLICT(room_id,user_id,group_id) DO UPDATE SET through_id=MAX(channel_group_reads.through_id,excluded.through_id)`).bind(roomId,user.id),
     db.prepare(`INSERT INTO announcement_reads(announcement_id,room_id,user_id,revision,read_at) SELECT a.id,a.room_id,m.user_id,a.revision,? FROM channel_announcements a JOIN rooms r ON r.id=a.room_id JOIN members m ON m.room_id=r.id WHERE a.room_id=? AND m.user_id=? AND ${readableGroup('a.group_id','r.id','m.user_id','m.role','r.owner')} ON CONFLICT(announcement_id,user_id) DO UPDATE SET revision=MAX(announcement_reads.revision,excluded.revision),read_at=excluded.read_at`).bind(now,roomId,user.id)
    ]);
    return json({ok:true});
   }
   if(path==='room/chat-read'&&request.method==='POST')return json(await readChannelChat({db,room,user,body}));
   if(path==='room/announcement'){
    const group=await channelGroup(db,roomId,'announcement',request.method==='GET'?url.searchParams.get('group'):body.group,user);
    return json(await announcementAPI({db,room,user,method:request.method,body,query:Object.fromEntries(url.searchParams),group,now}));
   }
  }
   async function lastChatClear(group){
    if(!config.roomStorage)return 0;
    return (await db.prepare("SELECT json_extract(data,'$.through') cutoff FROM events WHERE room_id=? AND group_id=? AND type='history-clear' ORDER BY id DESC LIMIT 1").bind(roomId,group).first())?.cutoff||0;
   }
  if(path==='room/history'&&request.method==='GET'){
    if(room.network_mode==='lan'&&config.localNetwork===false)fail('此频道仅限局域网访问',403);
    const group=await channelGroup(db,roomId,'text',url.searchParams.get('group'),user);
    const before=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER)),limit=Math.max(1,Math.min(100,Number(url.searchParams.get('limit'))||50)),q=clean(url.searchParams.get('q'),200);
    const cursor=(await db.prepare('SELECT COALESCE(MAX(id),0) id FROM events WHERE room_id=? AND group_id=?').bind(roomId,group).first()).id;
    const escaped=q.replace(/[\\%_]/g,'\\$&');
    const rows=await db.prepare("SELECT e.*,u.name,u.avatar FROM events e JOIN users u ON u.id=e.user_id WHERE e.room_id=? AND e.group_id=? AND e.type='message' AND e.id<? AND e.id<=?"+(q?" AND e.data LIKE ? ESCAPE '\\'":"")+" ORDER BY e.id DESC LIMIT ?").bind(roomId,group,before,cursor,...(q?['%'+escaped+'%']:[]),limit+1).all();
    const page=chatResponsePage(rows.results.slice(0,limit).map(e=>({...e,data:JSON.parse(e.data)})));
    return json({messages:page.reverse(),hasMore:rows.results.length>page.length,canClear:room.owner===user.id||room.member_role==='admin',cursor,clearedThrough:await lastChatClear(group),now});
   }
   if(path==='room/chat-feed'&&request.method==='GET'){
    if(room.status!=='active'||room.network_mode==='lan'&&config.localNetwork===false)fail('此频道暂不可访问',403);
    const group=await channelGroup(db,roomId,'text',url.searchParams.get('group'),user);
    const after=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Number(url.searchParams.get('after'))||0));
    const rows=(await db.prepare("SELECT e.*,u.name,u.avatar FROM events e JOIN users u ON u.id=e.user_id WHERE e.room_id=? AND e.group_id=? AND e.id>? AND e.type IN ('message','message-update','file-update','history-clear') ORDER BY e.id LIMIT 80").bind(roomId,group,after).all()).results;
    const page=chatResponsePage(rows.map(e=>({...e,data:JSON.parse(e.data)})));
    return json({events:page,cursor:page.at(-1)?.id??after,now});
   }
   if(path==='room/history/clear'&&request.method==='POST'){
    if(room.network_mode==='lan'&&config.localNetwork===false)fail('此频道仅限局域网访问',403);
    if(room.owner!==user.id&&room.member_role!=='admin')fail('只有房主或管理员可以清空频道聊天记录',403);
    if(body.confirmed!==true)fail('请先确认清空本频道的聊天记录');
    await rate(db,'history-clear:'+roomId+':'+user.id,10,600000);
    const group=await channelGroup(db,roomId,'text',body.group,user);
    let through=(await db.prepare('SELECT COALESCE(MAX(id),0) id FROM events WHERE room_id=? AND group_id=?').bind(roomId,group).first()).id;
    if(config.roomStorage)through=Math.max(through,(await db.prepare("SELECT seq FROM sqlite_sequence WHERE name='events'").first())?.seq||0);
    const operation=crypto.randomUUID(),data={room:roomId,group,through,operation,actor:user.name};
    await db.batch([
     db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) SELECT ?,?,?,'history-clear',?,?,? WHERE EXISTS(SELECT 1 FROM rooms r JOIN members m ON m.room_id=r.id WHERE r.id=? AND m.user_id=? AND (r.owner=? OR m.role='admin'))").bind(roomId,user.id,'',JSON.stringify(data),now,group,roomId,user.id,user.id),
     db.prepare("DELETE FROM events WHERE room_id=? AND group_id=? AND id<=? AND type IN ('message','message-update','file-update') AND EXISTS(SELECT 1 FROM events marker WHERE marker.room_id=? AND marker.type='history-clear' AND json_extract(marker.data,'$.operation')=?)").bind(roomId,group,through,roomId,operation)
    ]);
    const event=await db.prepare("SELECT * FROM events WHERE room_id=? AND type='history-clear' AND json_extract(data,'$.operation')=?").bind(roomId,operation).first();if(!event)fail('管理权限已变化，请刷新后重试',403);
    return json({cleared:true,event:{...event,data:JSON.parse(event.data)}});
   }
   if(['room/pause','room/resume','room/delete'].includes(path)&&request.method==='POST'){
   if(room.owner!==user.id)fail('只有创建者可以管理频道',403);
   if(path==='room/delete'){
    await db.batch(roomRemovalStatements(db,roomId));
    return json({ok:true,deleted:true});
   }
   const status=path==='room/pause'?'paused':'active';
   await db.batch([db.prepare('UPDATE rooms SET status=? WHERE id=?').bind(status,roomId),db.prepare('DELETE FROM peers WHERE room_id=?').bind(roomId)]);
   return json({ok:true,room:{...room,status}});
  }
  if(room.network_mode==='lan'&&config.localNetwork===false)fail('这个频道仅允许同一局域网的成员连接',403);
  if(room.status!=='active')return json({error:'频道已停止，请等待房主重新启用',code:'ROOM_UNAVAILABLE'},410);
  if(config.groupMove&&path==='room/move-member'&&request.method==='POST'){
   return json(await moveMember({db,room,user,body,now,moveRobot:config.moveRobot}));
  }
  if(path==='room/update'&&request.method==='POST'){
   if(room.owner!==user.id&&room.member_role!=='admin')fail('只有房主或管理员可以修改房间资料',403);const name=clean(body.name,40),topic=clean(body.topic,100),capacity=body.max_members===undefined?null:roomCapacity(body.max_members);if(!name)fail('请输入房间名称');const changed=await db.prepare("UPDATE rooms SET name=?,topic=?,max_members=COALESCE(?,max_members),info_revision=info_revision+1 WHERE id=? AND (owner=? OR EXISTS(SELECT 1 FROM members WHERE room_id=rooms.id AND user_id=? AND role='admin')) RETURNING info_revision,max_members").bind(name,topic,capacity,roomId,user.id,user.id).first();if(!changed)fail('管理权限已变化，请刷新后重试',403);const update={id:roomId,name,topic,max_members:changed.max_members,info_revision:changed.info_revision};await db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created) VALUES(?,?,?,'room-update',?,?)").bind(roomId,user.id,'',JSON.stringify(update),now).run();return json({room:{...room,...update}});
  }
  if(path==='room/moderate'&&request.method==='POST'){
   if(room.owner!==user.id&&room.member_role!=='admin')fail('只有房主或管理员可以管理设备权限',403);const bits={mic:1,audio:2,camera:4,screen:8,music:16},bit=bits[body.kind];if(!bit||typeof body.locked!=='boolean')fail('设备权限参数无效');const target=await db.prepare('SELECT m.* FROM members m WHERE room_id=? AND user_id=?').bind(roomId,clean(body.target,60)).first();if(!target)fail('成员不在此频道',404);if(target.user_id===user.id||target.user_id===room.owner||(room.owner!==user.id&&target.role==='admin'))fail('不能管理这位成员的设备权限',403);
   const policy=await db.prepare("UPDATE members SET media_locks=CASE WHEN ? THEN media_locks|? ELSE media_locks&~? END,media_revision=media_revision+1 WHERE room_id=? AND user_id=? AND user_id<>? AND user_id<>(SELECT owner FROM rooms WHERE id=members.room_id) AND (EXISTS(SELECT 1 FROM rooms WHERE id=members.room_id AND owner=?) OR (role<>'admin' AND EXISTS(SELECT 1 FROM members actor WHERE actor.room_id=members.room_id AND actor.user_id=? AND actor.role='admin'))) RETURNING media_locks,media_revision").bind(body.locked?1:0,bit,bit,roomId,target.user_id,user.id,user.id,user.id).first();if(!policy)fail('管理权限已变化，请刷新后重试',403);
   await db.batch([db.prepare("UPDATE peers SET mic=CASE WHEN (SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&1 THEN 0 ELSE mic END,deaf=CASE WHEN (SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&2 THEN 1 ELSE deaf END,camera=CASE WHEN (SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&4 THEN 0 ELSE camera END,sharing=CASE WHEN (SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&8 THEN 0 ELSE sharing END,music=CASE WHEN (SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&16 THEN 0 ELSE music END WHERE room_id=? AND user_id=?").bind(roomId,target.user_id),db.prepare('INSERT INTO moderation_audit(room_id,actor,target,kind,locked,revision,created) VALUES(?,?,?,?,?,?,?)').bind(roomId,user.id,target.user_id,body.kind,body.locked?1:0,policy.media_revision,now),db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created) VALUES(?,?,?,'media-policy',?,?)").bind(roomId,user.id,'',JSON.stringify({room:roomId,target:target.user_id,kind:body.kind,locked:body.locked,locks:policy.media_locks,revision:policy.media_revision,actor:user.name}),now)]);return json({ok:true,policy:{target:target.user_id,locks:policy.media_locks,revision:policy.media_revision}});
  }
  const peerId=clean(url.searchParams.get('peer')||body.peer,60);
  if(!/^[a-f0-9-]{36}$/.test(peerId))fail('连接标识无效');
  if(path==='room/enter'&&request.method==='POST'){
   if(config.requireMediaProtocol&&body.protocol!==3)return json({error:'请将客户端升级到 0.11.0 后进入此频道，以支持安全的成员管理',code:'CLIENT_UPGRADE_REQUIRED'},426);
   const resume=body.resume===true;
   const move=config.groupMove&&body.moveId!==undefined?moveTicket(body.moveId):'';
   if(resume&&move)fail('移动请求已失效',409);
   const conflict=await db.prepare('SELECT user_id,room_id,voice_group,move_supported,temporary_group FROM peers WHERE id=?').bind(peerId).first();
   const keepTemporary=resume&&conflict?.user_id===user.id&&conflict.room_id===roomId&&!!conflict.temporary_group;
   const voiceGroup=!move&&body.voiceGroup===TEXT_ONLY_GROUP&&config.requireMediaProtocol?TEXT_ONLY_GROUP:await channelGroup(db,roomId,'text',body.voiceGroup,move?null:user,keepTemporary);
   if(conflict&&(conflict.user_id!==user.id||conflict.room_id!==roomId||conflict.voice_group!==voiceGroup))fail('连接标识冲突，请重新加入语音组',403);
   const block=await db.prepare('SELECT expires FROM room_blocks WHERE room_id=? AND user_id=? AND expires>?').bind(roomId,user.id,now).first();if(block)return json({error:'你已被管理员移出频道，请稍后再进入',code:'PEER_KICKED'},403);
   const occupied=()=>db.prepare('SELECT id FROM peers WHERE user_id=? AND id<>?').bind(user.id,peerId).first();
   if(resume&&await occupied())return json({error:'账号已在另一个窗口进入频道',code:'PEER_REPLACED'},409);
   const count=await db.prepare('SELECT COUNT(*) n FROM peers WHERE room_id=? AND seen>? AND user_id<>?').bind(roomId,now-65000,user.id).first();
   if(!move&&room.max_members>0&&count.n>=room.max_members)fail('房间已满，当前上限 '+room.max_members+' 人',409);
   const groupAccess=temporary=>`EXISTS(SELECT 1 FROM channel_groups g WHERE g.id=? AND g.room_id=live.id AND g.kind='text'
    AND ${groupAllows('g','m.user_id','m.role','live.owner',temporary)})`;
   const grantTemporary=move&&voiceGroup?'NOT '+groupAccess(false):'?';
   const admission=move?admitMove:`(? IN ('',?) OR ${groupAccess(keepTemporary)})`;
   const result=await db.prepare(`INSERT INTO peers(id,user_id,room_id,seen,mic,sharing,deaf,client_protocol,voice_group,move_supported,temporary_group)
    SELECT ?,?,?,?,0,0,?,?,?,?,${grantTemporary} FROM rooms live JOIN members m ON m.room_id=live.id
    WHERE live.id=? AND live.status='active' AND m.user_id=? AND ${admission}
      AND (?=1 OR live.max_members=0 OR (SELECT COUNT(*) FROM peers WHERE room_id=live.id AND seen>? AND user_id<>?)<live.max_members)
    ON CONFLICT(user_id) DO UPDATE SET id=excluded.id,room_id=excluded.room_id,seen=excluded.seen,mic=0,sharing=0,camera=0,watch_viewing=0,
      music=0,music_source='',deaf=excluded.deaf,client_protocol=excluded.client_protocol,voice_group=excluded.voice_group,
      move_supported=excluded.move_supported,temporary_group=excluded.temporary_group,latency=NULL WHERE ?=0 OR peers.id=excluded.id`)
    .bind(peerId,user.id,roomId,now,(room.media_locks&2)?1:0,body.protocol===3?3:0,voiceGroup,
     Number(!!config.groupMove&&(body.groupMove===1||resume&&!!conflict?.move_supported)),move&&voiceGroup?voiceGroup:Number(keepTemporary),
     roomId,user.id,...(move?[now-65000,peerId,move,voiceGroup,now]:[voiceGroup,TEXT_ONLY_GROUP,voiceGroup]),
     Number(!!move),now-65000,user.id,Number(resume)).run();
   if(move&&!(result.meta?.changes??result.changes))return json({error:'移动请求已失效',code:'GROUP_MOVE_EXPIRED'},409);
   if(resume&&await occupied())return json({error:'账号已在另一个窗口进入频道',code:'PEER_REPLACED'},409);
   const activePeer=await db.prepare('SELECT temporary_group FROM peers WHERE id=? AND room_id=?').bind(peerId,roomId).first();
   if(!activePeer)fail('房间已满',409);
   if(resume)return json({resumed:true,voiceGroup,now});
   const cursor=await db.prepare('SELECT COALESCE(MAX(id),0) id FROM events WHERE room_id=?').bind(roomId).first();
   const scope=voiceGroup===TEXT_ONLY_GROUP?'':voiceGroup;
   const history=await db.prepare("SELECT e.*,u.name,u.avatar FROM events e JOIN users u ON u.id=e.user_id WHERE room_id=? AND group_id=? AND type='message' AND e.id<=? ORDER BY e.id DESC LIMIT 100").bind(roomId,scope,cursor.id).all();
   const rawWatch=scope?(await db.prepare('SELECT watch FROM channel_groups WHERE room_id=? AND id=?').bind(roomId,scope).first())?.watch:room.watch;
   return json({room:{...room,watch:rawWatch?JSON.parse(rawWatch):null},voiceGroup,temporaryGroup:!!activePeer.temporary_group,history:chatResponsePage(history.results.map(e=>({...e,data:JSON.parse(e.data)}))).reverse(),historyGroup:scope,clearedThrough:await lastChatClear(scope),cursor:cursor.id,now});
  }
  if(path==='room/role'&&request.method==='POST'){
   if(room.owner!==user.id)fail('只有房主可以设置或取消管理员',403);if(body.target===room.owner)fail('不能更改房主身份');if(!['admin','member'].includes(body.role))fail('身份无效');
   const member=await db.prepare('SELECT user_id,role FROM members WHERE user_id=? AND room_id=?').bind(clean(body.target,60),roomId).first();if(!member)fail('该成员不在频道中',404);if(member.role==='robot')fail('机器人身份不能更改为人工管理员',403);await db.prepare('UPDATE members SET role=? WHERE user_id=? AND room_id=?').bind(body.role,member.user_id,roomId).run();return json({ok:true});
  }
  if(path==='room/kick'&&request.method==='POST'){
   return json(await removeChannelMember({db,room,user,body,action:'kick',now}));
  }
  if(path==='room/leave'&&request.method==='POST'){await db.prepare('DELETE FROM peers WHERE id=? AND user_id=? AND room_id=?').bind(peerId,user.id,roomId).run();return json({ok:true})}
  const peer=await db.prepare('SELECT * FROM peers WHERE id=? AND user_id=? AND room_id=?').bind(peerId,user.id,roomId).first();
  if(!peer){
   const other=await db.prepare('SELECT id FROM peers WHERE user_id=?').bind(user.id).first();
   return json(other?{error:'账号已在另一个窗口进入频道',code:'PEER_REPLACED'}:{error:'正在恢复频道连接',code:'PEER_EXPIRED'},409);
  }
  if(peer.voice_group===TEXT_ONLY_GROUP&&['room/signal','room/media'].includes(path))fail('请先加入语音分组',403);
  const groupScope=peer.voice_group===TEXT_ONLY_GROUP?'':peer.voice_group;
  if(groupScope&&['room/state','room/media','room/signal','room/watch','room/watch-presence'].includes(path))await channelGroup(db,roomId,'text',groupScope,user);
  const watchRow=async()=>groupScope?(await db.prepare("SELECT watch FROM channel_groups WHERE room_id=? AND id=? AND kind='text'").bind(roomId,groupScope).first())?.watch??null:room.watch;
  if(path==='room/state'&&request.method==='GET'){
   await db.prepare('UPDATE peers SET seen=? WHERE id=?').bind(now,peerId).run();
   const move=config.groupMove&&peer.move_supported?await pendingMove(db,peerId,now):null;
   const people=await db.prepare(`SELECT p.*,CASE WHEN p.watch_viewing>0 THEN 1 ELSE 0 END watching,u.name,u.avatar,m.media_locks,m.media_revision,(SELECT public_key FROM login_identities WHERE user_id=p.user_id ORDER BY created LIMIT 1) identity_key,CASE WHEN p.user_id=r.owner THEN 'owner' ELSE m.role END role FROM peers p JOIN users u ON u.id=p.user_id JOIN rooms r ON r.id=p.room_id JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id WHERE p.room_id=? AND p.voice_group=? AND p.seen>? AND (p.voice_group=? OR ${readableGroup('p.voice_group','p.room_id','p.user_id','m.role','r.owner')}) ORDER BY p.id`).bind(roomId,peer.voice_group,now-65000,TEXT_ONLY_GROUP).all();
   const list=await db.prepare("SELECT e.*,u.name,u.avatar FROM events e JOIN users u ON u.id=e.user_id WHERE e.room_id=? AND (e.group_id=? OR e.group_id='' AND e.type IN ('room-update','media-policy','signal','announcement')) AND e.id>? AND (e.target IS NULL OR e.target=?) AND (e.type<>'signal' OR (e.created>? AND EXISTS(SELECT 1 FROM peers p WHERE p.id=e.peer_id AND p.room_id=e.room_id AND p.voice_group=? AND p.seen>?))) ORDER BY e.id LIMIT 200").bind(roomId,groupScope,Math.max(0,Number(url.searchParams.get('cursor'))||0),peerId,now-90000,peer.voice_group,now-65000).all();
   const {online,watching}=await db.prepare("SELECT COUNT(*) online,COALESCE(SUM(voice_group=? AND watch_viewing>0),0) watching FROM peers WHERE room_id=? AND seen>?").bind(peer.voice_group,roomId,now-65000).first();
   if(Math.random()<0.015)await db.batch([db.prepare("DELETE FROM events WHERE type='signal' AND created<?").bind(now-120000),db.prepare('DELETE FROM peers WHERE seen<?').bind(now-120000),db.prepare('DELETE FROM sessions WHERE expires<?').bind(now),db.prepare('DELETE FROM limits WHERE expires<?').bind(now)]);
   return json({room:{id:room.id,name:room.name,topic:room.topic,max_members:room.max_members,info_revision:room.info_revision},online,watching,peers:people.results,events:chatResponsePage(list.results.map(e=>({...e,data:JSON.parse(e.data)}))),watch:JSON.parse(await watchRow()||'null'),...(move?{move}:{}),now});
  }
  if(path==='room/watch-presence'&&request.method==='POST'){await db.prepare('UPDATE peers SET watch_viewing=? WHERE id=?').bind(body.watching===true&&await watchRow()?1:0,peerId).run();return json({ok:true})}
  if(path==='room/media'&&request.method==='POST'){await db.prepare("UPDATE peers SET mic=(? AND NOT ((SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&1)),sharing=(? AND NOT ((SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&8)),camera=(? AND NOT ((SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&4)),music=(? AND NOT ((SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&16)),music_source=CASE WHEN ? AND NOT ((SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&16) THEN ? ELSE '' END,deaf=(? OR ((SELECT media_locks FROM members WHERE room_id=peers.room_id AND user_id=peers.user_id)&2)<>0),seen=? WHERE id=?").bind(body.mic?1:0,body.sharing?1:0,body.camera?1:0,body.music?1:0,body.music?1:0,clean(body.music_source,100),body.deaf?1:0,now,peerId).run();return json({ok:true})}
  if(path==='room/recall'&&request.method==='POST'){
   const group=await channelGroup(db,roomId,'text',body.group,user);
   const id=Number(body.id);if(!Number.isSafeInteger(id)||id<1)fail('消息标识无效');const message=await db.prepare("SELECT * FROM events WHERE id=? AND room_id=? AND group_id=? AND type='message'").bind(id,roomId,group).first();if(!message)fail('消息不存在',404);if(message.user_id!==user.id)fail('只能撤回自己发送的消息',403);const at=Date.now();if(at>=message.created+180000)fail('消息发送已满三分钟，不能撤回',409);const data={text:'',recalled:true,recalledAt:at};const changed=await db.prepare("UPDATE events SET data=? WHERE id=? AND room_id=? AND user_id=? AND created>? AND COALESCE(json_extract(data,'$.recalled'),0)=0 RETURNING id").bind(JSON.stringify(data),id,roomId,user.id,at-180000).first();if(!changed)fail('消息已经撤回或超过三分钟',409);
   const files=(await db.prepare('SELECT id FROM attachments WHERE event_id=? AND room_id=? AND user_id=?').bind(id,roomId,user.id).all()).results,update={id,room:roomId,data};await db.batch([db.prepare("UPDATE attachments SET deleted=1,removed_reason='recalled' WHERE event_id=? AND room_id=? AND user_id=?").bind(id,roomId,user.id),db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) VALUES(?,?,?,'message-update',?,?,?)").bind(roomId,user.id,peerId,JSON.stringify(update),at,group),...files.map(file=>db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) VALUES(?,?,?,'file-update',?,?,?)").bind(roomId,user.id,peerId,JSON.stringify({id:file.id}),at,group))]);return json({message:{id,room:roomId,user_id:user.id,data,created:message.created},files});
  }
  if(path==='room/message'&&request.method==='POST'){
   const group=await channelGroup(db,roomId,'text',body.group,user);
   const text=clean(body.text,2000);let announcement;
   const mentionAll=!!config.channelMentionAll&&decodeChat(text).parts.some(part=>part.id===ALL_MEMBERS_ID);
   if(mentionAll&&room.owner!==user.id&&room.member_role!=='admin')fail('只有房主或管理员可以提醒全体成员',403);
   if(body.announcement!==undefined){
    const {id,group:sourceGroup}=body.announcement||{};
    if(typeof id!=='string'||!id||id.length>100)fail('公告标识无效');
    const source=await channelGroup(db,roomId,'announcement',sourceGroup,user);
    if(!await db.prepare('SELECT 1 FROM channel_announcements WHERE room_id=? AND group_id=? AND id=?').bind(roomId,source,id).first())fail('这条公告已删除或不可用',404);
    announcement={id,group:source};
   }
   const draft=body.imageDraft;
   if(draft!==undefined&&!config.publishImageDraft)fail('服务端需要升级以支持多图发送',409);
   if(!text&&!announcement&&draft===undefined)fail('消息不能为空');
   const data={text,announcement,...(mentionAll?{mentionAll:true}:{})};
   const insertMessage=(message,imageDraft='')=>db.prepare(`INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id${imageDraft?',image_draft':''}) SELECT ?,?,?,'message',?,?,?${imageDraft?',?':''}
    WHERE EXISTS(SELECT 1 FROM members m JOIN rooms r ON r.id=m.room_id
     WHERE r.id=? AND r.status='active' AND m.user_id=? AND ${readableGroup('?','r.id','m.user_id','m.role','r.owner')}
      AND (?=0 OR r.owner=m.user_id OR m.role='admin')) RETURNING id`)
    .bind(roomId,user.id,peerId,JSON.stringify(message),now,group,...(imageDraft?[imageDraft]:[]),roomId,user.id,group,group,Number(mentionAll)).first();
   const event=await (draft===undefined?insertMessage(data):config.publishImageDraft({draft,roomId,user,group,now,data,insertMessage}));
   if(!event)fail(mentionAll?'管理权限已变化，请刷新后重试':'这个分组已删除或不属于当前频道',mentionAll?403:404);
   return json({ok:true,id:event.id});
  }
  if(path==='room/signal'&&request.method==='POST'){
   const qualityOnly=liveViewRequest(body.data);
   if(!qualityOnly&&peer.voice_group)fail('当前语音组使用加密中转',409);
   if(!qualityOnly&&await db.prepare("SELECT 1 FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id WHERE p.room_id=? AND p.voice_group='' AND p.seen>? AND m.media_locks<>0 LIMIT 1").bind(roomId,now-65000).first())fail('频道设备权限受控时使用加密中转',409);
   const target=await db.prepare(`SELECT p.id FROM peers p JOIN rooms r ON r.id=p.room_id JOIN members m ON m.room_id=r.id AND m.user_id=p.user_id WHERE p.id=? AND p.room_id=? AND p.voice_group=? AND p.seen>? AND ${readableGroup('p.voice_group','p.room_id','p.user_id','m.role','r.owner')}`).bind(clean(body.target,60),roomId,peer.voice_group,now-65000).first();if(!target) return json({ok:false});
   if(!qualityOnly&&(!body.data||(!body.data.description&&!body.data.candidate&&body.data.restartIce!==true)))fail('信令无效');
   await db.prepare("INSERT INTO events(room_id,user_id,peer_id,target,type,data,created) VALUES(?,?,?,?,'signal',?,?)").bind(roomId,user.id,peerId,target.id,JSON.stringify(body.data),now).run();return json({ok:true});
  }
  if(path==='room/watch'&&request.method==='POST'){
   if(body.group!==undefined&&body.group!==groupScope)fail('已切换分组，请在当前分组操作',409);
   const action=body.action??'start';
   if(!['start','stop','update'].includes(action))fail('一起看操作无效');
   const rawWatch=await watchRow(),oldWatch=JSON.parse(rawWatch||'null');
   const table=groupScope?'channel_groups':'rooms',scopeID=groupScope||roomId;
   const saveWatch=next=>db.prepare(`UPDATE ${table} SET watch=? WHERE id=? AND watch IS ? AND EXISTS(SELECT 1 FROM peers WHERE id=? AND user_id=? AND room_id=? AND voice_group=?)`).bind(next,scopeID,rawWatch,peerId,user.id,roomId,peer.voice_group).run();
   if(action==='stop'){
    if(body.session&&oldWatch?.session!==body.session)fail('一起看已更新，请刷新后重试',409);
    const cleared=await saveWatch(null);if(!(cleared.meta?.changes??cleared.changes))fail('一起看已更新，请刷新后重试',409);
    await db.prepare('UPDATE peers SET watch_viewing=0 WHERE room_id=? AND voice_group=?').bind(roomId,peer.voice_group).run();return json({watch:null,group:groupScope,now});
   }
   if(action==='update'&&(!oldWatch||body.session!==oldWatch.session))fail('这次一起看已经结束',409);
   const sample=action==='update'&&body.syncSample===true;
   if(sample&&user.id!==(oldWatch.owner||oldWatch.controller))fail('只有发起人可以同步播放时钟',403);
   // A delayed heartbeat must not undo a seek/pause approved in the meantime.
   if(sample&&body.baseRevision!==oldWatch.revision)return json({watch:oldWatch,group:groupScope,now,staleSample:true});
   const kind=action==='start'?'start':['play','pause','seek'].includes(body.controlKind)?body.controlKind:null;
   const embedded=(action==='start'?body.provider:oldWatch?.provider)==='bilibili';
   let videoURL;
   if(embedded){
    const video=bilibiliVideo(body.url);
    if(!video||body.sourceId||body.sources?.length)fail(bilibiliEmbedError);
    if(action==='update'&&(sample||!kind||user.id!==(oldWatch.owner||oldWatch.controller)))fail('只有发起人可以控制房间播放',403);
    videoURL=video.url;
   }else videoURL=watchAddress(body.url).href;
   if(action==='update'&&videoURL!==oldWatch.url)fail('视频已更换，请重新打开一起看',409);
   const seconds=Number(body.seconds);if(!Number.isFinite(seconds)||seconds<0||embedded&&seconds>bilibiliMaxSeconds)fail('播放进度无效');
   const variants=embedded?[]:Array.isArray(body.sources)?body.sources:oldWatch?.url===videoURL?oldWatch.sources||[]:[];const sources=[];for(const source of variants.slice(0,5)){const address=watchAddress(source?.url,{allowLocalMarker:false});if(!['480','720','1080','1440','2160'].includes(String(source.quality)))fail('多画质视频参数无效');sources.push({quality:String(source.quality),url:address.href})}
   const sourceId=embedded?undefined:action==='start'?(/^[a-f0-9]{48}$/.test(body.sourceId||'')?body.sourceId:undefined):oldWatch?.sourceId;
   const playing=embedded&&action==='update'?(kind==='seek'?oldWatch.playing:kind==='play'):!!body.playing;
   const state={owner:action==='start'?user.id:oldWatch?.owner||oldWatch?.controller||user.id,owner_name:action==='start'?user.name:oldWatch?.owner_name||oldWatch?.controller_name||user.name,sourceId,session:action==='start'||!oldWatch?.session||oldWatch.url!==videoURL?crypto.randomUUID():oldWatch.session,sources,url:videoURL,title:clean(body.title,80)||'一起看的视频',seconds,playing,changed:now,controller:user.id,controller_name:user.name,revision:crypto.randomUUID()};
   if(embedded){state.provider='bilibili';state.startsAt=playing?now+bilibiliStartDelay:now}
   state.command=kind?{id:crypto.randomUUID(),kind}:oldWatch?.command;
   state.buffering=sample&&body.buffering===true;
   state.sequence=action==='start'?1:(Number.isSafeInteger(oldWatch?.sequence)?oldWatch.sequence:0)+1;
   const saved=await saveWatch(JSON.stringify(state));if(!(saved.meta?.changes??saved.changes))fail('一起看状态已更新，请稍后重试',409);return json({watch:state,group:groupScope,now});
  }
  fail('找不到这个操作',404);
 }catch(e){if(!e.status)console.error('API request failed',e);return json({error:e.status?e.message:'服务暂时出了点问题，请重试',...(e.code==='GROUP_ACCESS_DENIED'?{code:e.code}:{})},e.status||500)}
}

