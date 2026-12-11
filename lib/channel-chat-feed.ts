import {fileApi} from './client-files';
import type {ChatEntry} from '../app/components/ChatMessage';

type History = {messages:ChatEntry[];cursor:number;now:number;hasMore:boolean};
const histories=new Map<string,Promise<History>>();

export function recentChannelChat(account:string,room:string,group:string){
 const key=JSON.stringify([account,room,group]);
 const pending=histories.get(key);
 if(pending)return pending;
 const result:Promise<History>=fileApi('room/history?'+new URLSearchParams({room,group,limit:'24'}));
 histories.set(key,result);
 const remove=()=>{if(histories.get(key)===result)histories.delete(key);};
 void result.then(remove,remove);
 return result;
}

export function mergeChannelChat(rows:ChatEntry[],events:any[],limit:number){
 const map=new Map(rows.map(row=>[row.id,row]));
 for(const event of events){
  if(event.type==='message')map.set(event.id,event);
  if(event.type==='message-update'&&map.has(event.data.id)){const row=map.get(event.data.id)!;map.set(row.id,{...row,data:event.data.data});}
  if(event.type==='file-update')for(const [id,row] of map)
   if(row.data.attachments?.some(file=>file.id===event.data.id))map.set(id,{...row,data:{...row.data,attachments:row.data.attachments.map(file=>file.id===event.data.id?event.data:file)}});
  if(event.type==='history-clear')for(const id of map.keys())if(id<=event.data.through)map.delete(id);
 }
 return [...map.values()].sort((a,b)=>a.id-b.id).slice(-limit);
}
