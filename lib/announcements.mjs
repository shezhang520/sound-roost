import {noticeFormatting,readNoticeFormatting,trimNoticeFormatting} from './announcement-format.mjs';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const revision=value=>Number.isSafeInteger(value)&&value>0;
const PAGE_SIZE=20;

export async function announcementAPI({db,room,user,method,body={},query={},group='',now}){
 const canManageTasks=room.owner===user.id,canEdit=canManageTasks||room.member_role==='admin';
 const capabilities={version:2,canEdit,tasksEnabled:true,canManageTasks};
 const latest=()=>db.prepare('SELECT a.*,u.name author_name FROM channel_announcements a LEFT JOIN users u ON u.id=a.author WHERE a.room_id=? AND a.group_id=? ORDER BY a.published DESC,a.id DESC LIMIT 1').bind(room.id,group).first();
 function present({write_id,formatting,...notice},tasks=[]){
  return {...notice,formatting:readNoticeFormatting(formatting,notice.content.length),tasks};
 }
 async function includeTasks(notices){
  if(!notices.length)return [];
  const ids=notices.map(notice=>notice.id);
  const {results}=await db.prepare('SELECT announcement_id,id,title,details FROM channel_tasks WHERE room_id=? AND group_id=? AND announcement_id IN (SELECT value FROM json_each(?)) ORDER BY ordinal,id').bind(room.id,group,JSON.stringify(ids)).all();
  return notices.map(notice=>present(notice,results.filter(task=>task.announcement_id===notice.id).map(({id,title,details})=>({id,title,details}))));
 }
 async function get(){
  const params=method==='GET'?query:body,unreadOnly=params.view==='unread';
  if(params.noticeId!==undefined){
   const id=String(params.noticeId);
   if(!id||id.length>100)fail('公告标识无效');
   const announcement=await db.prepare('SELECT a.*,u.name author_name FROM channel_announcements a LEFT JOIN users u ON u.id=a.author WHERE a.room_id=? AND a.group_id=? AND a.id=?').bind(room.id,group,id).first();
   if(!announcement)fail('这条公告已删除或不可用',404);
   const [detail]=await includeTasks([announcement]);
   return {...capabilities,announcement:detail};
  }
  const before=Number(params.beforeCreated),beforeId=String(params.beforeId||'');
  if(beforeId&&(!Number.isSafeInteger(before)||before<0||beforeId.length>100))fail('公告分页参数无效');
  const cursor=beforeId?' AND (a.created<? OR (a.created=? AND a.id<?))':'';
  const rows=(await db.prepare(`SELECT a.*,u.name author_name,e.name editor_name,COALESCE(r.revision,0)<a.revision unread FROM channel_announcements a LEFT JOIN users u ON u.id=a.author LEFT JOIN users e ON e.id=a.editor LEFT JOIN announcement_reads r ON r.announcement_id=a.id AND r.user_id=? WHERE a.room_id=? AND a.group_id=?${unreadOnly?' AND COALESCE(r.revision,0)<a.revision':''}${cursor} ORDER BY a.created DESC,a.id DESC LIMIT ?`).bind(user.id,room.id,group,...(beforeId?[before,before,beforeId]:[]),PAGE_SIZE+1).all()).results;
  const counts=await db.prepare('SELECT COUNT(*) total,COALESCE(SUM(COALESCE(r.revision,0)<a.revision),0) unreadCount FROM channel_announcements a LEFT JOIN announcement_reads r ON r.announcement_id=a.id AND r.user_id=? WHERE a.room_id=? AND a.group_id=?').bind(user.id,room.id,group).first();
  const announcements=await includeTasks(rows.slice(0,PAGE_SIZE).map(a=>({...a,unread:!!a.unread}))),tail=announcements.at(-1),hasMore=rows.length>PAGE_SIZE;
  // Keep the singular response for clients released before the announcement board.
  const announcement=await latest(),read=announcement?await db.prepare('SELECT revision FROM announcement_reads WHERE announcement_id=? AND user_id=?').bind(announcement.id,user.id).first():null;
  return{...capabilities,announcements,...counts,hasMore,nextCursor:hasMore?{beforeCreated:tail.created,beforeId:tail.id}:null,announcement:announcement?present(announcement):null,unread:!!announcement&&(read?.revision||0)<announcement.revision};
 }
 if(method==='GET')return get();
 if(['read','readMany'].includes(body.action)){
  let items=body.items;
  if(body.action==='read'){
   const value=body.id?await db.prepare('SELECT id,revision FROM channel_announcements WHERE room_id=? AND group_id=? AND id=?').bind(room.id,group,String(body.id)).first():await latest();
   if(!value||body.revision!==value.revision)fail('公告已更新，请阅读新版公告',409);
   items=[{id:value.id,revision:body.revision}];
  }
  if(!Array.isArray(items)||!items.length||items.length>PAGE_SIZE||items.some(a=>!a||typeof a.id!=='string'||a.id.length>100||!revision(a.revision))||new Set(items.map(a=>a.id)).size!==items.length)fail('公告已读记录无效');
  // Acknowledge only displayed revisions, never a concurrent edit or an unseen page.
  await db.batch(items.map(a=>db.prepare('INSERT INTO announcement_reads(announcement_id,room_id,user_id,revision,read_at) SELECT id,room_id,?,revision,? FROM channel_announcements WHERE room_id=? AND group_id=? AND id=? AND revision=? ON CONFLICT(announcement_id,user_id) DO UPDATE SET revision=MAX(announcement_reads.revision,excluded.revision),read_at=excluded.read_at').bind(user.id,now,room.id,group,a.id,a.revision)));
  return get();
 }
 if(!canEdit)fail('只有房主或管理员可以管理频道公告',403);
 let action=body.action,id=String(body.id||'');
 if(!action){const old=await latest();action=old?'update':'create';id=old?.id||'';if(body.expectedRevision!==(old?.revision||0))fail('公告已被其他管理员修改，请刷新后重试',409)}
 if(!['create','update','delete'].includes(action))fail('公告操作无效');
 if(action!=='create'&&(!id||id.length>100||!revision(body.expectedRevision)))fail('公告版本无效');
 const access="EXISTS(SELECT 1 FROM rooms r JOIN members m ON m.room_id=r.id WHERE r.id=? AND m.user_id=? AND r.status='active' AND (r.owner=m.user_id OR m.role='admin'))";
 let value;
 if(action==='delete'){
  if(body.confirmed!==true)fail('请先确认删除公告');
  value=await db.prepare(`DELETE FROM channel_announcements WHERE room_id=? AND group_id=? AND id=? AND revision=? AND ${access} RETURNING id,revision`).bind(room.id,group,id,body.expectedRevision,room.id,user.id).first();
  if(value)await db.prepare('DELETE FROM announcement_reads WHERE announcement_id=? AND room_id=?').bind(id,room.id).run();
 }else{
  const title=String(body.title||'').trim(),raw=String(body.content||''),content=raw.trim();
  if(title.length>80||content.length>6000)fail('公告标题最多80字，正文最多6000字');
  let formatting=null;
  if(Object.hasOwn(body,'formatting')){
   try{formatting=JSON.stringify(trimNoticeFormatting(noticeFormatting(body.formatting,raw.length),raw.length-raw.trimStart().length,content.length))}
   catch(e){fail(e.message)}
  }
  const editing=action==='update';
  if(!editing)id=crypto.randomUUID();
  const taskDraft=Object.hasOwn(body,'tasks')?await prepareAnnouncementTasks(db,room.id,group,id,canManageTasks,body.tasks):null;
  if(!content){
   const hasTasks=taskDraft?taskDraft.length>0:editing&&await db.prepare('SELECT 1 FROM channel_tasks WHERE room_id=? AND group_id=? AND announcement_id=? LIMIT 1').bind(room.id,group,id).first();
   if(!hasTasks)fail('请填写公告正文或添加待办');
  }
  const writeId=crypto.randomUUID();
  const tasksGuard=taskDraft?` AND EXISTS(SELECT 1 FROM rooms WHERE id=? AND owner=?)
   AND (SELECT COUNT(*) FROM channel_tasks WHERE room_id=? AND group_id=? AND announcement_id IS NOT ?)+?<=100`:'';
  const guardArgs=taskDraft?[room.id,user.id,room.id,group,id,taskDraft.length]:[];
  const save=editing?db.prepare(`UPDATE channel_announcements SET revision=revision+1,title=?,formatting=COALESCE(?,CASE WHEN content=? THEN formatting ELSE '[]' END),
    content=?,editor=?,published=?,write_id=? WHERE room_id=? AND group_id=? AND id=? AND revision=? AND ${access}${tasksGuard}`)
   .bind(title,formatting,content,content,user.id,now,writeId,room.id,group,id,body.expectedRevision,room.id,user.id,...guardArgs):
   db.prepare(`INSERT INTO channel_announcements(id,room_id,revision,title,content,author,published,created,editor,group_id,formatting,write_id)
    SELECT ?,?,1,?,?,?,?,?,?,?,?,? WHERE ${access} AND (?='' OR EXISTS(SELECT 1 FROM channel_groups WHERE id=? AND room_id=? AND kind='announcement'))${tasksGuard}`)
   .bind(id,room.id,title,content,user.id,now,now,user.id,group,formatting??'[]',writeId,room.id,user.id,group,group,room.id,...guardArgs);
  const newRevision=editing?body.expectedRevision+1:1;
  const committed='EXISTS(SELECT 1 FROM channel_announcements WHERE id=? AND write_id=?)';
  const writes=[save];
  if(taskDraft){
   const draft=JSON.stringify(taskDraft);
   writes.push(db.prepare(`DELETE FROM channel_tasks WHERE announcement_id=? AND room_id=? AND group_id=? AND ${committed}
    AND id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?))`).bind(id,room.id,group,id,writeId,draft));
   writes.push(db.prepare(`INSERT INTO channel_tasks(id,room_id,group_id,announcement_id,ordinal,title,details,created)
    SELECT json_extract(value,'$.id'),?,?,?,CAST(key AS INTEGER),json_extract(value,'$.title'),json_extract(value,'$.details'),?
    FROM json_each(?) WHERE ${committed} ON CONFLICT(id) DO UPDATE SET title=excluded.title,details=excluded.details,ordinal=excluded.ordinal,
     revision=channel_tasks.revision+1 WHERE channel_tasks.announcement_id=excluded.announcement_id`).bind(room.id,group,id,now,draft,id,writeId));
  }
  writes.push(db.prepare(`INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id)
   SELECT ?,?,?,'announcement',?,?,? WHERE ${committed}`).bind(room.id,user.id,'',JSON.stringify({id,revision:newRevision,action}),now,group,id,writeId));
  const [saved]=await db.batch(writes);
  if(!(saved.meta?.changes??saved.changes))fail('公告或管理权限已变更，或待办已达 100 项',409);
  return get();
 }
 if(!value)fail('公告或管理权限已变更，请刷新后重试',409);
 await db.prepare("INSERT INTO events(room_id,user_id,peer_id,type,data,created,group_id) VALUES(?,?,?,'announcement',?,?,?)").bind(room.id,user.id,'',JSON.stringify({id:value.id,revision:value.revision,action}),now,group).run();
 return get();
}

async function prepareAnnouncementTasks(db,room,group,id,canManage,input){
 if(!canManage)fail('只有房主可以管理频道任务',403);
 if(!Array.isArray(input)||input.length>100)fail('每个公告组最多 100 项待办');
 const existing=await db.prepare('SELECT id FROM channel_tasks WHERE announcement_id=? AND room_id=? AND group_id=?').bind(id,room,group).all();
 const available=new Set(existing.results.map(row=>row.id));
 return input.map(task=>{
  const title=typeof task?.title==='string'?task.title.trim():'',details=typeof task?.details==='string'?task.details.trim():'';
  if(!title||title.length>100||details.length>1500)fail('任务标题需为 1–100 字，说明最多 1500 字');
  if(task.id!==undefined&&!available.delete(task.id))fail('公告待办已更改，请刷新后重试',409);
  return {id:task.id??crypto.randomUUID(),title,details};
 });
}
