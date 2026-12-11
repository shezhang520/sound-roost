import {groupAllows} from '../lib/channel-groups.mjs';

// A group UUID is the existing plugin room identifier on the connector wire.
// Membership, server permissions and port mapping still belong to its channel.
export function channelScope(db,id){
 const scope=String(id||'');
 const row=db.prepare("SELECT room_id,name FROM channel_groups WHERE id=? AND kind='text'").get(scope);
 return {room:row?.room_id||scope,group:row?scope:'',name:row?.name};
}

export function canAccessScope(db,room,group,user,allowTemporary=true){
 if(!group)return true;
 return !!db.prepare(`SELECT 1 FROM channel_groups g JOIN rooms r ON r.id=g.room_id
  JOIN members m ON m.room_id=r.id WHERE r.id=? AND g.id=? AND g.kind='text' AND m.user_id=?
  AND ${groupAllows('g','m.user_id','m.role','r.owner',allowTemporary)}`).get(room,group,user);
}
