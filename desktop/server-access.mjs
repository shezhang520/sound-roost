const failure=(message,status=403)=>Object.assign(Error(message),{status});
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
export class ServerAccess {
 constructor(controller){
  this.c=controller;this.s=controller.service;
  this.s.db.exec("CREATE TABLE IF NOT EXISTS server_bans(scope TEXT NOT NULL,user_id TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(scope,user_id));CREATE TABLE IF NOT EXISTS server_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,action TEXT NOT NULL,room_id TEXT,user_id TEXT,detail TEXT NOT NULL,created INTEGER NOT NULL);");
  this.query=this.s.db.prepare("SELECT * FROM server_bans WHERE user_id=? AND scope IN ('server',?) AND (expires=0 OR expires>?) LIMIT 1");
  this.install();
 }
 banned(user,room){return!!this.query.get(user,'room:'+room,Date.now())}
 check(user,room){const scope=this.c.channels.context.getStore()?.room;if(scope&&scope!==room)throw failure('这个频道不使用当前端口，请更新该频道的邀请码',409);if(this.banned(user.id,room))throw failure('你已被服务器列入黑名单，请联系管理员',403)}
 audit(action,room,user,detail=''){this.s.db.prepare('INSERT INTO server_audit(action,room_id,user_id,detail,created) VALUES(?,?,?,?,?)').run(action,room||null,user||null,String(detail).slice(0,250),Date.now());this.s.db.prepare('DELETE FROM server_audit WHERE id<(SELECT COALESCE(MAX(id),0)-2000 FROM server_audit)').run()}
 list(){return this.s.db.prepare("SELECT b.*,u.name,r.name room_name FROM server_bans b JOIN users u ON u.id=b.user_id LEFT JOIN rooms r ON b.scope='room:'||r.id WHERE b.expires=0 OR b.expires>? ORDER BY b.created DESC LIMIT 1000").all(Date.now())}
 users({q='',room}={}){return this.s.db.prepare("SELECT u.id,u.name,u.avatar,(SELECT MAX(seen) FROM peers WHERE user_id=u.id) seen FROM users u WHERE u.id<>? AND u.email NOT LIKE '%@robot.invalid' AND NOT EXISTS(SELECT 1 FROM room_robots b WHERE b.user_id=u.id) AND instr(lower(u.name),lower(?))>0"+(room?' AND EXISTS(SELECT 1 FROM members WHERE room_id=? AND user_id=u.id)':'')+' ORDER BY u.name LIMIT 100').all(this.c.ownerID,String(q).slice(0,80),...(room?[room]:[]))}
 async ban({user,peer,room,scope='room',reason='',hours=0}={}){
  if(peer){const member=this.s.db.prepare('SELECT * FROM peers WHERE id=?').get(String(peer));if(!member)throw failure('成员已离线',404);user=member.user_id;room=member.room_id}
  if(!['room','server'].includes(scope)||!this.s.db.prepare('SELECT 1 FROM users WHERE id=?').get(String(user)))throw failure('黑名单目标无效',400);
  if(user===this.c.ownerID||this.s.db.prepare('SELECT 1 FROM room_robots WHERE user_id=?').get(user))throw failure('服务器管理员和机器人不能列入黑名单；机器人请移出频道',400);
  if(scope==='room'&&!this.s.db.prepare('SELECT 1 FROM rooms WHERE id=?').get(String(room)))throw failure('频道不存在',404);
  if(!Number.isFinite(Number(hours))||Number(hours)<0||Number(hours)>8760)throw failure('封禁期限无效',400);
  const key=scope==='server'?'server':'room:'+room,expires=Number(hours)?Date.now()+Math.round(Number(hours)*3600000):0;
  this.s.db.exec('BEGIN IMMEDIATE');try{this.s.db.prepare('INSERT INTO server_bans VALUES(?,?,?,?,?) ON CONFLICT(scope,user_id) DO UPDATE SET reason=excluded.reason,created=excluded.created,expires=excluded.expires').run(key,user,String(reason).replace(/[\x00-\x1f]/g,' ').slice(0,200),Date.now(),expires);this.s.db.prepare('DELETE FROM peers WHERE user_id=?'+(scope==='room'?' AND room_id=?':'')).run(user,...(scope==='room'?[room]:[]));this.s.db.exec('COMMIT')}catch(e){this.s.db.exec('ROLLBACK');throw e}
  for(const ws of this.s.clients)if(ws.peer.user_id===user&&(scope==='server'||ws.peer.room_id===room))ws.close(4003,'你已被服务器列入黑名单，请联系管理员');this.s.broadcastPresence();this.audit('ban',scope==='room'?room:null,user,key);return{bans:this.list()};
 }
 unban({scope,user}={}){this.s.db.prepare('DELETE FROM server_bans WHERE scope=? AND user_id=?').run(String(scope),String(user));this.audit('unban',null,user,scope);return{bans:this.list()}}
 install(){
  const s=this.s,core=s.core.bind(s);
  s.isBanned=(user,room)=>this.banned(user,room);
  s.core=async(method,pathname,raw,cookie,...rest)=>{
   const url=new URL(pathname,'https://tongpin.local'),route=url.pathname,scoped=this.c.channels.context.getStore()?.room;let body={};try{body=JSON.parse(raw?.toString()||'{}')}catch{}
   let room=url.searchParams.get('room')||body.room;
   if(['rooms/join','rooms/invite','room/activity'].some(v=>route==='/api/'+v)){const code=String(url.searchParams.get('code')||body.code||'').toUpperCase();room=s.db.prepare('SELECT id FROM rooms WHERE code=?').get(code)?.id}
   if(scoped&&route==='/api/rooms'&&method==='POST')return Response.json({error:'请在服务端管理页创建频道并配置独立端口'},{status:403});
   if(scoped&&room&&scoped!==room)return Response.json({error:'当前入口属于另一个频道，请使用目标频道的最新邀请码',code:'ROOM_ENDPOINT_CHANGED'},{status:409});
   if(room){let user;try{user=s.files.user(cookie)}catch{}if(user&&this.banned(user.id,room))return Response.json({error:'你已被服务器列入黑名单，请联系管理员',code:'PEER_KICKED'},{status:403})}
   const restricted={'/api/room/announcement':!['read','readMany'].includes(body.action)?'announcementManage':null,'/api/room/update':'roomEdit','/api/room/groups':body.action==='request-access'?null:'roomEdit','/api/room/moderate':'moderate','/api/room/move-member':'moveMember','/api/room/kick':'kick','/api/room/remove-member':'kick','/api/room/history/clear':'historyClear'}[route];if(restricted&&method==='POST'){try{const actor=s.files.user(cookie);this.c.permissions.require(actor.id,room,restricted)}catch(e){return Response.json({error:e.message},{status:e.status||403})}}
   const kicked=route==='/api/room/kick'&&body.target?s.db.prepare('SELECT r.room_id,r.robot_id FROM room_robots r WHERE r.peer_id=?').get(body.target):null;
   const result=await core(method,pathname,raw,cookie,...rest);
   if(result.ok&&route==='/api/room/announcement'){const value=await result.json(),actor=s.files.user(cookie);value.canEdit=!!value.canEdit&&!!this.c.permissions.effective(actor.id,room).announcementManage;return Response.json(value,{status:result.status,headers:result.headers})}
   if(result.ok&&method==='GET'&&['/api/room/groups','/api/room/members'].includes(route)){
    const value=await result.json(),actor=s.files.user(cookie),access=this.c.permissions.effective(actor.id,room);
    if(route==='/api/room/groups'&&!access.roomEdit){value.canManage=false;for(const group of value.groups)group.pending=0}
    if(route==='/api/room/members'){
     value.canKick=!!value.canKick&&!!access.kick;
     value.canModerate=!!value.canModerate&&!!access.moderate;
     value.canMove=!!value.canMove&&!!access.moveMember;
     value.canMoveRobots=!!value.canMoveRobots&&value.canMove&&!!access.robotManage;
     if(!value.canModerate)for(const member of value.members)delete member.media_locks;
    }
    return Response.json(value,{status:result.status,headers:result.headers});
   }
   if(result.ok&&(route==='/api/room/groups'||route==='/api/room/members')){
    const value=await result.json(),actor=s.files.user(cookie),caps=this.c.permissions.effective(actor.id,room);
    if(route.endsWith('/groups'))value.canManage=!!value.canManage&&caps.roomEdit;
    else value.canKick=!!value.canKick&&caps.kick;
    return Response.json(value,{status:result.status,headers:result.headers});
   }
   if(result.ok&&kicked)await this.c.bots?.disable(kicked.room_id,kicked.robot_id);
   if(result.ok&&route==='/api/config'&&scoped){const value=await result.json();value.port=this.c.channels.configuration(scoped)?.port;return Response.json(value,{status:result.status,headers:result.headers})}
   if(result.ok&&route==='/api/rooms'&&method==='GET'){const value=await result.json();value.rooms=value.rooms.filter(r=>(!scoped||r.id===scoped)&&!this.banned(s.files.user(cookie).id,r.id));return Response.json(value,{status:result.status,headers:result.headers})}
   if(result.ok&&route==='/api/rooms/invite'){const value=await result.json(),r=s.db.prepare('SELECT * FROM rooms WHERE code=?').get(String(url.searchParams.get('code')).toUpperCase());value.invite=this.c.channels.entry(r,url.searchParams.get('scope')==='lan'?'lan':'public',url.searchParams.get('address')||undefined);return Response.json(value,{status:result.status,headers:result.headers})}
   return result;
  };
  for(const object of [s.files,s.robots]){
   const access=object.access.bind(object);
   object.access=(user,id,...args)=>{
    const room=object===s.robots?channelScope(s.db,id).room:id,scoped=this.c.channels.context.getStore()?.room;
    if(scoped&&room!==scoped)throw failure('当前入口属于另一个频道，请使用目标频道的最新邀请码',409);
    this.check(user,room);return access(user,id,...args);
   };
  }
  const describe=s.files.describe.bind(s.files);s.files.describe=(file,user)=>{const value=describe(file,user);if(value.canManage&&file.user_id!==user.id){try{value.canManage=this.c.permissions.effective(user.id,file.room_id).fileManage}catch{value.canManage=false}}return value};
  const request=s.hostRequest.bind(s);s.hostRequest=async(req,res,listener)=>{
   const room=this.c.channels.context.getStore()?.room,u=new URL(req.url,'https://tongpin.local');
   if(room&&u.pathname.startsWith('/updates/')){send(res,404,{error:'客户端更新请使用主服务端口'});return}
   if(room&&u.pathname==='/room-status'){const target=s.db.prepare('SELECT id FROM rooms WHERE code=?').get(u.searchParams.get('code'));if(target&&target.id!==room){send(res,409,{error:'频道端口已经改变，请更新邀请码'});return}}
   if(room&&u.pathname==='/api/files/list'&&!u.searchParams.get('room')){u.searchParams.set('room',room);req.url=u.pathname+u.search}
   return request(req,res,listener);
  };
  const authorize=s.authorizeSocket.bind(s);s.authorizeSocket=(req,socket,head,listener,...args)=>{
   const room=new URL(req.url,'https://tongpin.local').searchParams.get('room');if(listener.channelRoom&&listener.channelRoom!==room){socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy();return}
   try{this.check(s.files.user(req.headers.cookie||''),room)}catch{socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy();return}return authorize(req,socket,head,listener,...args);
  };
 }
}
import {channelScope} from './channel-scope.mjs';

