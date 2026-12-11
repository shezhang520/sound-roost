import {channelGroup,groupAllows} from './channel-groups.mjs';

const fail=(message,status=400,code)=>{throw Object.assign(Error(message),{status,code})};
const uuid=/^[a-f0-9-]{36}$/;

export async function moveMember({db,room,user,body,now,moveRobot}){
 if(room.owner!==user.id&&room.member_role!=='admin')fail('只有房主或管理员可以移动成员',403);
 const byMember=body.member!==undefined;
 const targetId=byMember?body.member:body.target;
 if(typeof targetId!=='string'||!uuid.test(targetId)||typeof body.group!=='string')fail('移动目标无效');
 const group=await channelGroup(db,room.id,'text',body.group,user,false);
 const target=await db.prepare(`SELECT p.id,p.voice_group,p.move_supported,m.user_id,m.role
  FROM peers p JOIN members m ON m.room_id=p.room_id AND m.user_id=p.user_id
  WHERE ${byMember?'p.user_id':'p.id'}=? AND p.room_id=? AND p.seen>?`).bind(targetId,room.id,now-65000).first();
 if(!target)fail('成员已离线',404);
 if(target.user_id===user.id||target.user_id===room.owner||target.role==='admin'&&user.id!==room.owner)fail('你没有权限移动这个成员',403);
 if(target.voice_group===group)fail('成员已在这个房间',409);
 if(target.role==='robot'){
  if(!moveRobot)fail('此频道暂不支持移动机器人',409);
  await moveRobot({room:room.id,peer:target.id,group,actor:user.id});
  return {ok:true,moved:true};
 }
 if(!target.move_supported)fail('对方需要更新声栖后才能移动',409);
 const pending=await db.prepare(`INSERT INTO channel_peer_moves(peer_id,id,group_id,actor,expires)
  SELECT p.id,?,?,?,? FROM peers p JOIN rooms r ON r.id=p.room_id
  JOIN members target ON target.room_id=r.id AND target.user_id=p.user_id
  JOIN members actor ON actor.room_id=r.id AND actor.user_id=?
  WHERE p.id=? AND r.id=? AND r.status='active' AND p.seen>? AND p.move_supported=1
    AND p.voice_group<>? AND p.user_id<>actor.user_id AND p.user_id<>r.owner AND target.role<>'robot'
    AND (r.owner=actor.user_id OR actor.role='admin' AND target.role='member')
    AND (?='' OR EXISTS(SELECT 1 FROM channel_groups g WHERE g.id=? AND g.room_id=r.id AND g.kind='text'
      AND ${groupAllows('g','actor.user_id','actor.role','r.owner',false)}))
  ON CONFLICT(peer_id) DO UPDATE SET id=excluded.id,group_id=excluded.group_id,actor=excluded.actor,expires=excluded.expires
  RETURNING peer_id`).bind(crypto.randomUUID(),group,user.id,now+25000,user.id,target.id,room.id,now-65000,group,group,group).first();
 if(!pending)fail('成员或房间状态已变化，请刷新后重试',409);
 return {ok:true,pending:true};
}

export function pendingMove(db,peer,now){
 return db.prepare(`SELECT move.id,move.group_id AS "group",COALESCE(g.name,r.default_lounge_name,'') name,u.name actor
  FROM channel_peer_moves move JOIN peers p ON p.id=move.peer_id JOIN rooms r ON r.id=p.room_id
  JOIN users u ON u.id=move.actor LEFT JOIN channel_groups g ON g.id=move.group_id AND g.room_id=r.id AND g.kind='text'
  WHERE move.peer_id=? AND move.expires>? AND (move.group_id='' OR g.id IS NOT NULL)`).bind(peer,now).first();
}

// Evaluated inside the atomic peer replacement. The old peer owns the offer
// and its replacement consumes it through the peer update trigger.
export const admitMove=`EXISTS(SELECT 1 FROM channel_peer_moves offer JOIN peers prior ON prior.id=offer.peer_id
 JOIN members operator ON operator.room_id=prior.room_id AND operator.user_id=offer.actor
 WHERE prior.user_id=m.user_id AND prior.room_id=live.id AND prior.seen>? AND prior.move_supported=1
   AND prior.id<>? AND offer.id=? AND offer.group_id=? AND offer.expires>?
   AND (operator.user_id=live.owner OR operator.role='admin' AND m.role='member')
   AND (offer.group_id='' OR EXISTS(SELECT 1 FROM channel_groups g WHERE g.id=offer.group_id AND g.room_id=live.id AND g.kind='text'
     AND ${groupAllows('g','operator.user_id','operator.role','live.owner',false)})))`;

export function moveTicket(value){
 if(typeof value!=='string'||!uuid.test(value))fail('移动请求已失效',409,'GROUP_MOVE_EXPIRED');
 return value;
}
