import {channelGroup,readableGroup,TEXT_ONLY_GROUP} from './channel-groups.mjs';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};

export const memberCountsSQL=`(SELECT COUNT(DISTINCT p.user_id) FROM peers p JOIN members roster ON roster.room_id=p.room_id AND roster.user_id=p.user_id
 WHERE p.room_id=r.id AND p.seen>? AND roster.role<>'robot') online,
 (SELECT COUNT(*) FROM members roster WHERE roster.room_id=r.id AND roster.role<>'robot') memberCount`;

export async function channelMembers(db,room,user,query,now,groupMove=false){
 const q=String(query.get('q')||'').trim().slice(0,80);
 const requested=Number(query.get('offset'))||0;
 const offset=Math.min(100000,Math.max(0,Math.floor(requested)));
 const mentionGroup=query.has('mentionGroup')?await channelGroup(db,room.id,'text',query.get('mentionGroup'),user):'';
 const rows=(await db.prepare(`WITH viewer(user_id,role,owner,mention_group) AS (VALUES(?,?,?,?))
  SELECT u.id,u.name,u.avatar,m.joined,m.role,m.media_locks,p.id peer,p.mic,p.deaf,p.camera,p.sharing,p.music,p.move_supported,
  (SELECT public_key FROM login_identities WHERE user_id=u.id ORDER BY created LIMIT 1) identity_key,
  CASE WHEN p.voice_group=? OR ${readableGroup('p.voice_group','m.room_id','viewer.user_id','viewer.role','viewer.owner')} THEN p.voice_group ELSE NULL END voice_group,
  CASE WHEN p.seen>? THEN 1 ELSE 0 END online
  FROM members m JOIN users u ON u.id=m.user_id LEFT JOIN peers p ON p.user_id=m.user_id AND p.room_id=m.room_id CROSS JOIN viewer
  WHERE m.room_id=? AND instr(lower(u.name),lower(?))>0 AND ${readableGroup('viewer.mention_group','m.room_id','m.user_id','m.role','viewer.owner')}
  ORDER BY online DESC, u.id=? DESC, m.role='admin' DESC, u.name COLLATE NOCASE, u.id LIMIT 101 OFFSET ?`).bind(user.id,room.member_role,room.owner,mentionGroup,TEXT_ONLY_GROUP,now-65000,room.id,q,room.owner,offset).all()).results;
 const counts=await db.prepare(`SELECT COUNT(*) total,COALESCE(SUM(p.seen>?),0) online FROM members m
  LEFT JOIN peers p ON p.user_id=m.user_id AND p.room_id=m.room_id WHERE m.room_id=?`).bind(now-65000,room.id).first();
 const manager=room.owner===user.id||room.member_role==='admin';
 return {...counts,canKick:manager,canModerate:manager,canMove:groupMove&&manager,canMoveRobots:groupMove&&manager,next:rows.length>100?offset+100:null,members:rows.slice(0,100).map(({mic,deaf,camera,sharing,music,media_locks,move_supported,...member})=>({
  ...member,role:member.id===room.owner?'owner':member.role,online:!!member.online,
  peer:member.online?member.peer:null,voice_group:member.online?member.voice_group:null,
  ...(manager?{media_locks,move_supported:groupMove&&!!move_supported}:{}),
  ...(member.online&&member.voice_group!==null&&member.voice_group!==TEXT_ONLY_GROUP?{media:{mic:!!mic,audio:!deaf,camera:!!camera,sharing:!!sharing,music:!!music}}:{}),
 }))};
}

export async function removeChannelMember({db,room,user,body,action,now}){
 const self=action==='leave';
 const target=self?user.id:action==='kick'?(await db.prepare('SELECT user_id FROM peers WHERE id=? AND room_id=?').bind(String(body.target||''),room.id).first())?.user_id:body.user;
 if(typeof target!=='string'||!target||target.length>100)fail('该成员已不在频道',404);
 if(target===room.owner)fail(self?'房主不能退出自己的频道，可在频道管理中删除频道':'不能移出频道房主',403);
 if(!self&&(target===user.id||room.owner!==user.id&&room.member_role!=='admin'))fail('只有房主或管理员可以移出成员',403);
 const condition=self?'user_id=?':`user_id<>? AND (EXISTS(SELECT 1 FROM rooms WHERE id=members.room_id AND owner=?) OR
  (role NOT IN ('admin','robot') AND EXISTS(SELECT 1 FROM members actor WHERE actor.room_id=members.room_id AND actor.user_id=? AND actor.role='admin')))`;
 const auth=self?[user.id]:[user.id,user.id,user.id];
 const matches='room_id=? AND user_id=? AND '+condition;
 const absent='NOT EXISTS(SELECT 1 FROM members WHERE room_id=? AND user_id=?)';
 const statements=[];
 statements.push(db.prepare(`INSERT INTO events(room_id,user_id,peer_id,type,data,created)
  SELECT room_id,user_id,'','membership-notice',json_object('action',?,'name',(SELECT name FROM users WHERE id=members.user_id)),?
  FROM members WHERE ${matches}`).bind(self?'leave':'remove',now,room.id,target,...auth));
 if(!self)statements.push(db.prepare(`INSERT INTO room_blocks(room_id,user_id,expires) SELECT room_id,user_id,? FROM members WHERE ${matches}
  ON CONFLICT(room_id,user_id) DO UPDATE SET expires=MAX(room_blocks.expires,excluded.expires)`).bind(now+60000,room.id,target,...auth));
 const result=await db.batch([...statements,
  db.prepare(`DELETE FROM members WHERE ${matches}`).bind(room.id,target,...auth),
  ...['peers','channel_group_reads','announcement_reads','channel_task_checks'].map(table=>db.prepare(`DELETE FROM ${table} WHERE room_id=? AND user_id=? AND ${absent}`).bind(room.id,target,room.id,target)),
  db.prepare(`DELETE FROM channel_group_access WHERE group_id IN (SELECT id FROM channel_groups WHERE room_id=?) AND user_id=? AND ${absent}`).bind(room.id,target,room.id,target),
 ]);
 const deletion=result[statements.length];
 if(!(deletion.meta?.changes??deletion.changes))fail('成员不存在或你的管理权限已变化',403);
 return {ok:true,removed:target};
}
