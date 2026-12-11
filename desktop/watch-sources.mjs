import {randomBytes} from 'node:crypto';
import {groupAllows,TEXT_ONLY_GROUP} from '../lib/channel-groups.mjs';
import {unsupportedWatchSource,watchAddress} from '../lib/watch-policy.mjs';

const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function sharedVideo(value){
 if(value?.kind!=='relay'||value.is_drm||value.drm_tech_type||value.is_preview)throw fail(unsupportedWatchSource);
 if(!/^[a-f0-9]{32}$/.test(value.root||'')||!['hls','mp4','webm'].includes(value.mediaKind))throw fail('视频共享信息无效');
 const source=watchAddress(value.source).href;
 if(new URL(source).hostname==='watch-relay.invalid'&&!source.endsWith('/'+value.root))throw fail('本地视频来源无效');
 return{kind:'relay',source,referer:source,root:value.root,mediaKind:value.mediaKind,title:String(value.title||'').slice(0,160)};
}
export class WatchSources{
 constructor(service){this.s=service;this.values=new Map();this.timer=setInterval(()=>this.sweep(),60000);this.timer.unref()}
 readScope(scope){return this.s.db.prepare("SELECT watch,status FROM rooms WHERE id=? UNION ALL SELECT g.watch,r.status FROM channel_groups g JOIN rooms r ON r.id=g.room_id WHERE g.id=? AND g.kind='text' LIMIT 1").get(scope,scope)}
 sweep(){for(const[id,v]of this.values){const row=this.readScope(v.group||v.room),w=row?.watch?JSON.parse(row.watch):null;if(!row||row.status!=='active'||Date.now()-v.created>(w?.sourceId===id?21600000:120000))this.values.delete(id)}}
 access(cookie,room,external=false,ip='127.0.0.1',expected){
  const user=this.s.files.user(cookie),r=this.s.files.access(user,String(room||''),external,ip);
  const scope=this.s.channelListeners?.context.getStore()?.room;
  if(scope&&scope!==r.id)throw fail('不能从其他频道端口读取视频',403);
  const peer=this.s.db.prepare('SELECT id,voice_group FROM peers WHERE room_id=? AND user_id=? AND seen>?').get(r.id,user.id,Date.now()-65000);
  if(r.status!=='active'||!peer)throw fail('请先进入这个频道',403);
  const group=peer.voice_group===TEXT_ONLY_GROUP?'':peer.voice_group;
  if(expected!==undefined&&expected!==group)throw fail('已切换分组，请在当前分组操作',403);
  let watch=r.watch;
  if(group){
   const row=this.s.db.prepare(`SELECT g.watch FROM channel_groups g JOIN rooms r ON r.id=g.room_id JOIN members m ON m.room_id=r.id WHERE r.id=? AND g.id=? AND g.kind='text' AND m.user_id=? AND ${groupAllows('g','m.user_id','m.role','r.owner')}`).get(r.id,group,user.id);
   if(!row)throw fail('你没有访问这个分组的权限',403);
   watch=row.watch;
  }
  return{user,room:{...r,watch,group},peer:peer.id};
 }
 action(method,path,raw,cookie,external,ip){try{this.sweep();const u=new URL(path,'https://tongpin.local'),body=method==='POST'?JSON.parse(raw||'{}'):Object.fromEntries(u.searchParams),{user,room}=this.access(cookie,body.room,external,ip,body.group);
  if(method==='POST'){const source=sharedVideo(body.source);for(const[id,v]of this.values)if(v.owner===user.id&&v.room===room.id&&v.group===room.group&&JSON.parse(room.watch||'null')?.sourceId!==id)this.values.delete(id);if(this.values.size>=32)throw fail('正在共享的视频过多，请结束旧的一起看',429);const id=randomBytes(24).toString('hex');this.values.set(id,{room:room.id,group:room.group,owner:user.id,created:Date.now(),source});return Response.json({id,group:room.group},{headers:{'Cache-Control':'no-store'}})}
  const watch=JSON.parse(room.watch||'null'),entry=this.values.get(body.id);if(!entry||entry.room!==room.id||entry.group!==room.group||watch?.sourceId!==body.id||watch?.session!==body.session)throw fail('共享视频源已结束或过期，请发起人重新开启一起看',410);return Response.json({source:entry.source},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e.status?e.message:'共享视频请求无效'},{status:e.status||400,headers:{'Cache-Control':'no-store'}})}}
 validate(body,cookie,external,ip){if((body.action??'start')!=='start')return;const {user,room}=this.access(cookie,body.room,external,ip,body.group),previous=this.values.get(JSON.parse(room.watch||'null')?.sourceId);if(previous?.source.kind==='relay'&&previous.owner!==user.id)throw fail('只有发起人可以更换视频，请联系发起人',409);if(!body.sourceId)return;const value=this.values.get(body.sourceId);if(!value||value.owner!==user.id||value.room!==room.id||value.group!==room.group||value.source.source!==watchAddress(body.url).href||Date.now()-value.created>120000)throw fail('共享视频授权已过期，请重新解析',409)}
 retain(room,group,id){for(const[key,value]of this.values)if(value.room===room&&value.group===group&&key!==id)this.values.delete(key)}
 close(){clearInterval(this.timer);this.values.clear()}
}
