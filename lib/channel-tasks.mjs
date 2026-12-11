import {readableGroup} from './channel-groups.mjs';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const taskId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);

export async function channelTasks({db,room,group,user,method,body,now}){
 const canManage=room.owner===user.id;
 async function list(){
  const rows=await db.prepare(`SELECT t.id,t.title,t.details,t.revision,t.created,a.title announcementTitle,c.completed_at
   FROM channel_tasks t LEFT JOIN channel_task_checks c ON c.task_id=t.id AND c.user_id=?
   LEFT JOIN channel_announcements a ON a.id=t.announcement_id
   WHERE t.room_id=? AND t.group_id=? ORDER BY COALESCE(a.created,t.created) DESC,t.announcement_id,t.ordinal,t.id LIMIT 100`).bind(user.id,room.id,group).all();
  return {canManage,tasks:rows.results.map(({completed_at,...task})=>({...task,done:completed_at!==null}))};
 }
 if(method==='GET')return list();
 if(method!=='POST')fail('任务操作无效');
 const {action,id,revision}=body;
 if(action==='check'){
  if(!taskId(id)||typeof body.done!=='boolean')fail('任务标识或完成状态无效');
  const task=await db.prepare('SELECT id FROM channel_tasks WHERE id=? AND room_id=? AND group_id=?').bind(id,room.id,group).first();
  if(!task)fail('这项任务已删除',404);
  if(body.done)await db.prepare(`INSERT INTO channel_task_checks(task_id,room_id,user_id,completed_at)
   SELECT t.id,t.room_id,m.user_id,? FROM channel_tasks t JOIN rooms r ON r.id=t.room_id
   JOIN members m ON m.room_id=r.id WHERE t.id=? AND t.room_id=? AND t.group_id=? AND m.user_id=?
   AND ${readableGroup('t.group_id','r.id','m.user_id','m.role','r.owner')}
   ON CONFLICT(task_id,user_id) DO NOTHING`).bind(now,id,room.id,group,user.id).run();
  else await db.prepare('DELETE FROM channel_task_checks WHERE task_id=? AND room_id=? AND user_id=?').bind(id,room.id,user.id).run();
  return list();
 }
 if(!canManage)fail('只有房主可以管理频道任务',403);
 if(!['create','edit','delete'].includes(action))fail('任务操作无效');
 if(action!=='create'&&(!taskId(id)||!Number.isSafeInteger(revision)||revision<1))fail('任务版本无效');
 const owner='EXISTS(SELECT 1 FROM rooms WHERE id=? AND owner=? AND status=\'active\')';
 let changed;
 if(action==='delete'){
  if(body.confirmed!==true)fail('请确认删除任务');
  const removed=await db.batch([
   db.prepare(`DELETE FROM channel_tasks WHERE id=? AND room_id=? AND group_id=? AND revision=? AND announcement_id IS NULL AND ${owner}`).bind(id,room.id,group,revision,room.id,user.id),
   db.prepare('DELETE FROM channel_task_checks WHERE task_id=? AND room_id=? AND NOT EXISTS(SELECT 1 FROM channel_tasks WHERE id=?)').bind(id,room.id,id)
  ]);
  changed=removed[0].meta?.changes??removed[0].changes;
 }else{
  const title=typeof body.title==='string'?body.title.trim():'',details=typeof body.details==='string'?body.details.trim():'';
  if(!title||title.length>100||details.length>1500)fail('任务标题需为 1–100 字，说明最多 1500 字');
  const saved=action==='create'?await db.prepare(`INSERT INTO channel_tasks(id,room_id,group_id,title,details,created)
   SELECT ?,?,?,?,?,? WHERE ${owner} AND (SELECT COUNT(*) FROM channel_tasks WHERE room_id=? AND group_id=?)<100
   AND (?='' OR EXISTS(SELECT 1 FROM channel_groups WHERE id=? AND room_id=? AND kind='announcement'))`).bind(crypto.randomUUID(),room.id,group,title,details,now,room.id,user.id,room.id,group,group,group,room.id).run():
   await db.prepare(`UPDATE channel_tasks SET title=?,details=?,revision=revision+1 WHERE id=? AND room_id=? AND group_id=? AND revision=? AND announcement_id IS NULL AND ${owner}`).bind(title,details,id,room.id,group,revision,room.id,user.id).run();
  changed=saved.meta?.changes??saved.changes;
 }
 if(!changed)fail(action==='create'?'无法创建任务，每个公告组最多 100 项':'任务已更改，请刷新后重试',409);
 return list();
}
