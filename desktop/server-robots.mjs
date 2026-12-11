export class ServerRobots {
 constructor(controller){
  this.c=controller;this.s=controller.service;this.states=new Map();this.launching=new Map();this.closed=false;this.busy=false;
  this.s.db.exec('CREATE TABLE IF NOT EXISTS server_robot_bindings(room_id TEXT NOT NULL,robot_id TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL,PRIMARY KEY(room_id,robot_id));');
  const remove=this.s.robotsRemove.bind(this.s);this.s.robotsRemove=async data=>{const value=await remove(data);this.s.db.prepare('DELETE FROM server_robot_bindings WHERE robot_id=?').run(data.id);return value};this.s.robotsAttach=data=>this.attach(data);this.s.robotsDetach=data=>this.disable(data.room,data.id);this.s.serverRobotState=()=>this.list();this.s.serverRobotRetry=data=>this.attach(data);
 }
 desired(){return this.s.db.prepare("SELECT b.*,r.id channel_id,r.name room_name,g.name group_name,r.status FROM server_robot_bindings b LEFT JOIN channel_groups g ON g.id=b.room_id AND g.kind='text' JOIN rooms r ON r.id=COALESCE(g.room_id,b.room_id) ORDER BY b.created").all()}
 list(){return this.desired().map(row=>{const live=this.s.robots.live.get(row.room_id+':'+row.robot_id),state=this.states.get(row.room_id+':'+row.robot_id);return{...row,running:!!live,error:live?.error||state?.error||'',attempts:state?.attempts||0,playing:live?.current?.title||'',nextRetry:state?.next||0}})}
 async attach({room,id}={}){
  this.c.session();const scope=channelScope(this.s.db,room),channel=this.s.db.prepare('SELECT * FROM rooms WHERE id=?').get(scope.room);if(!channel||channel.owner!==this.c.ownerID)throw Error('请选择此服务器管理的频道');if(channel.status!=='active'||!this.c.channels.listeners.has(channel.id))throw Error('请先启用该频道并检查端口');
  if(!this.s.db.prepare('SELECT 1 FROM robot_library WHERE owner=? AND id=?').get(this.c.ownerID,String(id)))throw Error('请先导入机器人插件');
  this.s.db.prepare('INSERT INTO server_robot_bindings VALUES(?,?,1,?) ON CONFLICT(room_id,robot_id) DO UPDATE SET enabled=1').run(room,id,Date.now());this.states.delete(room+':'+id);
  if(!this.s.robots.live.has(room+':'+id))try{await this.ensure({room_id:room,robot_id:id},true)}catch(e){throw e}this.c.access.audit('robot-attach',room,null,id);return this.s.robots.list({room,scope:'local'});
 }
 async disable(room,id){this.s.db.prepare('UPDATE server_robot_bindings SET enabled=0 WHERE room_id=? AND robot_id=?').run(room,id);const live=this.s.robots.live.get(room+':'+id);if(live)this.s.robots.stop(live);this.states.delete(room+':'+id);this.c.access.audit('robot-detach',room,null,id);return this.s.robots.list({room,scope:'local'})}
 async ensure(row,forced=false){
  const id=row.room_id+':'+row.robot_id;if(this.launching.has(id))return this.launching.get(id);if(this.closed)return;const promise=this.launch(row,forced);this.launching.set(id,promise);try{return await promise}finally{this.launching.delete(id)}
 }
 async launch(row,forced=false){
  const key=row.room_id+':'+row.robot_id,previous=this.states.get(key)||{attempts:0,next:0,error:''};if(!forced&&(previous.attempts>=3||Date.now()<previous.next))return;
  const state={attempts:previous.attempts+1,next:Date.now()+Math.min(60000,5000*2**previous.attempts),started:Date.now(),error:''};this.states.set(key,state);
  try{this.c.session();await this.s.robots.attach({room:row.room_id,id:row.robot_id,scope:'local',launch:true})}catch(e){state.error=String(e.message).slice(0,250);throw e}
 }
 start(){this.timer=setInterval(()=>void this.tick(),3000);this.timer.unref();void this.tick()}
 async tick(){if(this.busy||this.closed)return;this.busy=true;try{for(const row of this.desired()){if(this.closed)break;
  const key=row.room_id+':'+row.robot_id,live=this.s.robots.live.get(key),state=this.states.get(key);
  if(!row.enabled||row.status!=='active'||!this.c.channels.listeners.has(row.channel_id)){if(live)this.s.robots.stop(live);continue}
  if(live){if(state&&Date.now()-state.started>60000)this.states.delete(key);continue}
  if(!this.s.db.prepare('SELECT 1 FROM server_robot_bindings WHERE room_id=? AND robot_id=? AND enabled=1').get(row.room_id,row.robot_id))continue;
  try{await this.ensure(row)}catch{}
 }}finally{this.busy=false}}
 stopRoom(id){for(const live of [...this.s.robots.live.values()])if(live.channel===id)this.s.robots.stop(live)}
 forgetRoom(id){this.stopRoom(id);const scopes=[id,...this.s.db.prepare("SELECT id FROM channel_groups WHERE room_id=? AND kind='text'").all(id).map(group=>group.id)];for(const scope of scopes){this.s.db.prepare('DELETE FROM server_robot_bindings WHERE room_id=?').run(scope);for(const key of this.states.keys())if(key.startsWith(scope+':'))this.states.delete(key)}}
 close(){this.closed=true;clearInterval(this.timer)}
}
import {channelScope} from './channel-scope.mjs';

