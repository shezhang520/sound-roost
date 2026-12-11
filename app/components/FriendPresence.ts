import {tr as t} from '../../lib/language.mjs';

export type PresenceStatus='online'|'busy'|'away'|'playing';
export const presenceLabels:Record<PresenceStatus,string>={online:'在线',busy:'忙碌',away:'离开',playing:'正在玩'};
type FriendPresence={online:boolean,activity?:string,status?:Exclude<PresenceStatus,'playing'>};

export function friendPresenceState(friend:FriendPresence,unavailable=false){
 if(unavailable||!friend.online)return 'offline';
 return friend.status==='busy'||friend.status==='away'?friend.status:'online';
}

export function friendPresenceLabel(friend:FriendPresence,unavailable=false,onlineLabel?:string){
 if(unavailable)return t('状态未知');
 const status=friendPresenceState(friend);
 if(status==='offline')return t('离线');
 if(status!=='online')return t(presenceLabels[status]);
 return friend.activity?t('正在玩 {0}',friend.activity):onlineLabel??t('在线');
}
