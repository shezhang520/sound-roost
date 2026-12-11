const kinds=new Set(['text','announcement']);
const defaultGroups=[
 {kind:'text',name:'公共客厅',column:'default_lounge_name'},
 {kind:'announcement',name:'频道公告',column:'default_announcement_name'},
];
export const TEXT_ONLY_GROUP='text-only';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const mayEdit=(room,user)=>room.owner===user.id||room.member_role==='admin';
const recent=65000;
const adminOnly=(group)=>`(${group}.access_roles=1 AND ${group}.allow_requests=0)`;
export const temporaryGroup=(group,user)=>`(${group}.kind='text' AND EXISTS(SELECT 1 FROM peers visit WHERE visit.user_id=${user} AND visit.room_id=${group}.room_id AND visit.voice_group=${group}.id AND visit.temporary_group=1 AND visit.seen>CAST(strftime('%s','now') AS INTEGER)*1000-65000))`;
export const groupAllows=(group,user,role,owner,allowTemporary=true)=>`(${owner}=${user} OR (${group}.access_roles & CASE ${role} WHEN 'admin' THEN 1 WHEN 'member' THEN 2 ELSE 0 END)<>0 OR (NOT ${adminOnly(group)} AND EXISTS(SELECT 1 FROM channel_group_access a WHERE a.group_id=${group}.id AND a.user_id=${user} AND a.state='approved')) OR (${role}='robot' AND EXISTS(SELECT 1 FROM room_robots b WHERE b.room_id=${group}.id AND b.user_id=${user}))${allowTemporary?' OR '+temporaryGroup(group,user):''})`;
export const readableGroup=(id,room,user,role,owner)=>`(${id}='' OR EXISTS(SELECT 1 FROM channel_groups g WHERE g.id=${id} AND g.room_id=${room} AND ${groupAllows('g',user,role,owner)}))`;

export async function channelGroup(db,room,kind,value,actor,allowTemporary=true){
 if(value===''||value===null||value===undefined)return '';
 if(typeof value!=='string'||!/^[-a-f0-9]{36}$/.test(value))fail('频道分组无效');
 const group=actor?await db.prepare(`SELECT g.id,g.allow_requests,${groupAllows('g','m.user_id','m.role','r.owner',allowTemporary)} allowed FROM channel_groups g JOIN rooms r ON r.id=g.room_id JOIN members m ON m.room_id=r.id WHERE g.room_id=? AND g.id=? AND g.kind=? AND m.user_id=?`).bind(room,value,kind,actor.id).first():await db.prepare('SELECT id FROM channel_groups WHERE room_id=? AND id=? AND kind=?').bind(room,value,kind).first();
 if(!group)fail('这个分组已删除或不属于当前频道',404);
 if(actor&&!group.allowed)throw Object.assign(Error(group.allow_requests?'权限不足，请申请进入这个分组':'你没有访问这个分组的权限'),{status:403,code:'GROUP_ACCESS_DENIED'});
 return group.id;
}

export const unreadMessageWhere=`e.type='message' AND e.user_id<>? AND COALESCE(json_extract(e.data,'$.recalled'),0)=0
 AND (COALESCE(json_extract(e.data,'$.text'),'')<>'' OR COALESCE(json_extract(e.data,'$.attachments[0].name'),'') NOT LIKE 'tongpin-room-profile-v1-%')`;

export async function channelActivity(db,room,user){
 const messages=await db.prepare(`SELECT COUNT(*) n FROM (SELECT 1 FROM events e
  LEFT JOIN channel_group_reads r ON r.room_id=e.room_id AND r.group_id=e.group_id AND r.user_id=?
  JOIN rooms room ON room.id=e.room_id JOIN members m ON m.room_id=e.room_id AND m.user_id=?
  WHERE e.room_id=? AND ${unreadMessageWhere} AND e.id>COALESCE(r.through_id,0) AND ${readableGroup('e.group_id','room.id','m.user_id','m.role','room.owner')} LIMIT 100)`).bind(user,user,room,user).first();
 const announcements=await db.prepare(`SELECT COUNT(*) n FROM (SELECT 1 FROM channel_announcements a
  LEFT JOIN announcement_reads r ON r.announcement_id=a.id AND r.user_id=?
  JOIN rooms room ON room.id=a.room_id JOIN members m ON m.room_id=a.room_id AND m.user_id=?
  WHERE a.room_id=? AND a.author<>? AND COALESCE(r.revision,0)<a.revision AND ${readableGroup('a.group_id','room.id','m.user_id','m.role','room.owner')} LIMIT 100)`).bind(user,user,room,user).first();
 return Math.min(100,messages.n+announcements.n);
}

async function list(db,room,user,now){
 const allowed=groupAllows('g','m.user_id','m.role','r.owner');
 const groups=(await db.prepare(`SELECT g.id,g.kind,g.name,g.access_roles roles,g.allow_requests requestable,a.state accessState,${allowed} allowed,
  (NOT ${groupAllows('g','m.user_id','m.role','r.owner',false)} AND ${temporaryGroup('g','m.user_id')}) temporary,
  CASE WHEN g.allow_requests=1 AND (r.owner=m.user_id OR m.role='admin') THEN (SELECT COUNT(*) FROM channel_group_access p WHERE p.group_id=g.id AND p.state='pending') ELSE 0 END pending
  FROM channel_groups g JOIN rooms r ON r.id=g.room_id JOIN members m ON m.room_id=r.id LEFT JOIN channel_group_access a ON a.group_id=g.id AND a.user_id=m.user_id
  WHERE g.room_id=? AND g.kind IN ('text','announcement') AND m.user_id=? AND (g.allow_requests=1 OR ${allowed} OR r.owner=m.user_id OR m.role='admin') ORDER BY g.created,g.id`).bind(room.id,user.id).all()).results;
 const [voices,text,announcements]=await Promise.all([
  db.prepare("SELECT p.voice_group id,COUNT(*) count FROM peers p WHERE p.room_id=? AND p.seen>? GROUP BY p.voice_group").bind(room.id,now-recent).all(),
  db.prepare(`SELECT e.group_id id,COUNT(*) count FROM events e
   LEFT JOIN channel_group_reads r ON r.room_id=e.room_id AND r.group_id=e.group_id AND r.user_id=?
   WHERE e.room_id=? AND ${unreadMessageWhere} AND e.id>COALESCE(r.through_id,0) GROUP BY e.group_id`).bind(user.id,room.id,user.id).all(),
  db.prepare(`SELECT a.group_id id,COUNT(*) count FROM channel_announcements a
   LEFT JOIN announcement_reads r ON r.announcement_id=a.id AND r.user_id=?
   WHERE a.room_id=? AND a.author<>? AND COALESCE(r.revision,0)<a.revision GROUP BY a.group_id`).bind(user.id,room.id,user.id).all(),
 ]);
 const online=new Map(voices.results.map(r=>[r.id,r.count]));
 const maps={text:new Map(text.results.map(r=>[r.id,r.count])),announcement:new Map(announcements.results.map(r=>[r.id,r.count]))};
 const defaults=defaultGroups.map(({kind,name,column})=>({id:'',kind,name:room[column]||name,customName:!!room[column],roles:3,allowed:1,accessState:null}));
 return {canManage:mayEdit(room,user),canRenameDefaults:true,groups:[...defaults,...groups].map(group=>({...group,requestable:!!group.requestable,allowed:!!group.allowed,temporary:!!group.temporary,count:group.allowed?maps[group.kind].get(group.id)||0:0,online:group.kind==='text'&&group.allowed?online.get(group.id)||0:0}))};
}

const manageGroup=`EXISTS(SELECT 1 FROM rooms r JOIN members m ON m.room_id=r.id WHERE r.id=? AND m.user_id=? AND (r.owner=m.user_id OR m.role='admin'))`;
async function accessList(db,room,group,body){
 const query=String(body.search||'').trim().slice(0,80),offset=Math.min(100000,Math.max(0,Math.floor(Number(body.offset)||0)));
 const filter=['pending','approved','denied'].includes(body.filter)?body.filter:'';
 const settings=await db.prepare('SELECT access_roles roles,allow_requests FROM channel_groups WHERE room_id=? AND id=?').bind(room.id,group).first();
 if(!settings)fail('这个分组已删除或不属于当前频道',404);
 const people=`FROM members m JOIN users u ON u.id=m.user_id LEFT JOIN channel_group_access a ON a.group_id=? AND a.user_id=m.user_id
  WHERE m.room_id=? AND m.user_id<>? AND m.role<>'robot' AND instr(lower(u.name),lower(?))>0`;
 const params=[group,room.id,room.owner,query];
 const [page,counts]=await Promise.all([
  db.prepare(`SELECT u.id,u.name,m.role,a.state ${people} AND (?='' OR a.state=?) ORDER BY COALESCE(a.state='pending',0) DESC,u.name COLLATE NOCASE,u.id LIMIT 41 OFFSET ?`).bind(...params,filter,filter,offset).all(),
  db.prepare(`SELECT COUNT(*) AS "all",COUNT(CASE WHEN a.state='pending' THEN 1 END) pending,COUNT(CASE WHEN a.state='approved' THEN 1 END) approved,COUNT(CASE WHEN a.state='denied' THEN 1 END) denied ${people}`).bind(...params).first()
 ]);
 return {roles:settings.roles,requestable:!!settings.allow_requests,counts,members:page.results.slice(0,40),next:page.results.length>40?offset+40:null};
}

async function changeGroupAccess(db,room,user,body,now){
 const group=await channelGroup(db,room.id,body.kind,body.id);
 if(!group)fail('公共分组始终可进入');
 if(body.action==='request-access'){
  if(!(await db.prepare('SELECT allow_requests FROM channel_groups WHERE room_id=? AND id=?').bind(room.id,group).first())?.allow_requests)fail('这个分组未开放申请',403);
  const result=await db.prepare(`INSERT INTO channel_group_access(group_id,user_id,state,updated)
   SELECT g.id,m.user_id,'pending',? FROM channel_groups g JOIN rooms r ON r.id=g.room_id JOIN members m ON m.room_id=r.id
   WHERE g.room_id=? AND g.id=? AND g.allow_requests=1 AND m.user_id=? AND m.role<>'robot' AND NOT ${groupAllows('g','m.user_id','m.role','r.owner')}
   ON CONFLICT(group_id,user_id) DO UPDATE SET state='pending',updated=excluded.updated WHERE state='denied' AND updated<=?`).bind(now,room.id,group,user.id,now-60000).run();
  const row=await db.prepare('SELECT state FROM channel_group_access WHERE group_id=? AND user_id=?').bind(group,user.id).first();
  if(!(result.meta?.changes??result.changes)&&row?.state==='denied')fail('请在一分钟后重新申请',429);
  return list(db,room,user,now);
 }
 if(!mayEdit(room,user))fail('只有房主或管理员可以管理频道分组',403);
 if(body.action==='access-list')return {access:await accessList(db,room,group,body)};
 if(body.action==='permissions'){
  if(!Number.isInteger(body.roles)||body.roles<0||body.roles>3)fail('分组身份权限无效');
  const expected=body.expectedRoles??null;
  if(expected!==null&&(!Number.isInteger(expected)||expected<0||expected>3)||[body.requestable,body.expectedRequestable].some(value=>value!==undefined&&typeof value!=='boolean'))fail('分组身份权限无效');
  const requestable=body.requestable===undefined?null:Number(body.requestable),expectedRequest=body.expectedRequestable===undefined?null:Number(body.expectedRequestable);
  const changed=await db.prepare(`UPDATE channel_groups SET access_roles=?,allow_requests=COALESCE(?,allow_requests) WHERE id=? AND room_id=? AND (? IS NULL OR access_roles=?) AND (? IS NULL OR allow_requests=?) AND ${manageGroup} RETURNING id`).bind(body.roles,requestable,group,room.id,expected,expected,expectedRequest,expectedRequest,room.id,user.id).first();
  if(!changed)fail('分组或管理权限已变化，请刷新后重试',409);
 }else{
  if(!['approve','deny','revoke'].includes(body.decision)||typeof body.user!=='string'||body.user.length>100||body.user===room.owner)fail('成员授权操作无效');
  if(body.decision==='revoke')await db.prepare(`DELETE FROM channel_group_access WHERE group_id=? AND user_id=? AND ${manageGroup}`).bind(group,body.user,room.id,user.id).run();
  else{
   const changed=await db.prepare(`INSERT INTO channel_group_access(group_id,user_id,state,updated)
    SELECT g.id,m.user_id,?,? FROM channel_groups g JOIN members m ON m.room_id=g.room_id
    WHERE g.id=? AND g.room_id=? AND m.user_id=? AND m.role<>'robot' AND NOT (?='approve' AND ${adminOnly('g')} AND m.role<>'admin') AND ${manageGroup}
    ON CONFLICT(group_id,user_id) DO UPDATE SET state=excluded.state,updated=excluded.updated RETURNING user_id`).bind(body.decision==='approve'?'approved':'denied',now,group,room.id,body.user,body.decision,room.id,user.id).first();
   if(!changed)fail('成员不存在或你的管理权限已变化',403);
  }
 }
 return {...await list(db,room,user,now),access:await accessList(db,room,group,body)};
}

export async function groupsAPI({db,room,user,body,method,now}){
 if(method==='GET')return list(db,room,user,now);
 if(['access-list','permissions','access','request-access'].includes(body.action)){
  if(!kinds.has(body.kind))fail('分组操作无效');
  return changeGroupAccess(db,room,user,body,now);
 }
 if(!mayEdit(room,user))fail('只有房主或管理员可以管理频道分组',403);
 const {action,kind,id}=body;
 if(!kinds.has(kind)||!['create','rename','delete'].includes(action))fail('分组操作无效');
 const name=typeof body.name==='string'?body.name.trim():'';
 if(action!=='delete'&&(!name||name.length>40||/[\x00-\x1f\x7f]/.test(name)))fail('分组名称需为 1–40 个字符');
 const access=`EXISTS(SELECT 1 FROM rooms r JOIN members m ON m.room_id=r.id WHERE r.id=? AND m.user_id=? AND r.status='active' AND (r.owner=m.user_id OR m.role='admin'))`;
 if(action==='rename'&&id===''){
  const {column}=defaultGroups.find(group=>group.kind===kind);
  const changed=await db.prepare(`UPDATE rooms SET ${column}=? WHERE id=? AND ${access} RETURNING id`).bind(name,room.id,room.id,user.id).first();
  if(!changed)fail('分组或管理权限已变化，请刷新后重试',409);
  return list(db,{...room,[column]:name},user,now);
 }
 if(action!=='create'&&!await channelGroup(db,room.id,kind,id))fail('默认分组只能重命名');
 let changed;
 try{
  if(action==='create'){
   const roles=body.roles??3,requestable=body.requestable??false;
   if(!Number.isInteger(roles)||roles<0||roles>3||typeof requestable!=='boolean')fail('分组身份权限无效');
   changed=await db.prepare(`INSERT INTO channel_groups(id,room_id,kind,name,created,access_roles,allow_requests) SELECT ?,?,?,?,?,?,?
    WHERE ${access} AND (SELECT COUNT(*) FROM channel_groups WHERE room_id=?)<60 RETURNING id`).bind(crypto.randomUUID(),room.id,kind,name,now,roles,Number(requestable),room.id,user.id,room.id).first();
  }else if(action==='rename'){
   changed=await db.prepare(`UPDATE channel_groups SET name=? WHERE id=? AND room_id=? AND kind=? AND ${access} RETURNING id`).bind(name,id,room.id,kind,room.id,user.id).first();
  }else{
   if(body.confirmed!==true)fail('请先确认删除分组');
   changed=await db.prepare(`DELETE FROM channel_groups WHERE id=? AND room_id=? AND kind=? AND ${access}
    AND NOT EXISTS(SELECT 1 FROM peers WHERE room_id=? AND voice_group=? AND seen>?)
    AND NOT EXISTS(SELECT 1 FROM events WHERE room_id=? AND group_id=? AND type='message')
    AND NOT EXISTS(SELECT 1 FROM channel_announcements WHERE room_id=? AND group_id=?)
    AND NOT EXISTS(SELECT 1 FROM attachments WHERE room_id=? AND group_id=? AND deleted=0)
    AND NOT EXISTS(SELECT 1 FROM channel_tasks WHERE room_id=? AND group_id=?)
    AND NOT EXISTS(SELECT 1 FROM room_robots WHERE room_id=?)
    RETURNING id`).bind(id,room.id,kind,room.id,user.id,room.id,id,now-recent,room.id,id,room.id,id,room.id,id,room.id,id,id).first();
   if(changed)await db.batch([db.prepare('DELETE FROM channel_group_reads WHERE room_id=? AND group_id=?').bind(room.id,id),db.prepare('DELETE FROM channel_group_access WHERE group_id=?').bind(id),db.prepare('DELETE FROM robot_policies WHERE room_id=?').bind(id),db.prepare('DELETE FROM server_robot_bindings WHERE room_id=?').bind(id)]);
  }
 }catch(error){
  if(/UNIQUE constraint|SQLITE_CONSTRAINT_UNIQUE/.test(error.message))fail('已有同类型的同名分组',409);
  throw error;
 }
 if(!changed)fail(action==='delete'?'只能删除空分组。请先让成员退出语音组或移除分组中的内容。':action==='create'?'无法创建分组，请检查权限和分组数量':'分组或管理权限已变化，请刷新后重试',409);
 return list(db,room,user,now);
}

export async function readChannelChat({db,room,user,body}){
 const group=await channelGroup(db,room.id,'text',body.group,user);
 if(!Number.isSafeInteger(body.through)||body.through<1)fail('消息已读位置无效');
 await db.prepare(`INSERT INTO channel_group_reads(room_id,user_id,group_id,through_id)
  SELECT room_id,?,group_id,id FROM events WHERE room_id=? AND group_id=? AND id=? AND type='message'
  ON CONFLICT(room_id,user_id,group_id) DO UPDATE SET through_id=MAX(channel_group_reads.through_id,excluded.through_id)`).bind(user.id,room.id,group,body.through).run();
 const [remaining,unread]=await Promise.all([
  db.prepare(`SELECT COUNT(*) n FROM events e LEFT JOIN channel_group_reads r ON r.room_id=e.room_id AND r.group_id=e.group_id AND r.user_id=?
   WHERE e.room_id=? AND e.group_id=? AND ${unreadMessageWhere} AND e.id>COALESCE(r.through_id,0)`).bind(user.id,room.id,group,user.id).first(),
  channelActivity(db,room.id,user.id),
 ]);
 return {ok:true,groupUnread:remaining.n,unread};
}
