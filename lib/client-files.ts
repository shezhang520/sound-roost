import {rememberAttachmentSource} from './attachment-bridge';

export type ChannelFile={id:string,room_id:string,room_name?:string,group_id?:string,folder_id?:string,user_id:string,uploadedBy?:string|null,name:string,mime:string,size:number,created:number,expires:number|null,permanent:boolean,available:boolean,image:boolean,relay?:boolean,previewLocal?:boolean,senderSource?:boolean,senderPreview?:boolean,archived?:boolean,video?:boolean,url:string,canManage:boolean,canRecall?:boolean,recallUntil?:number|null,removedReason?:string|null};
export const fileSize=(n:number)=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':n<1099511627776?(n/1073741824).toFixed(2)+' GB':(n/1099511627776).toFixed(2)+' TB';
export async function fileApi(path:string,data?:unknown,signal?:AbortSignal){const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',signal});const value:any=await r.json();if(!r.ok)throw Error(value.error||'文件操作失败');return value}
export function searchMentionMembers(room:string,group:string,q:string,signal:AbortSignal){
 return fileApi('room/members?'+new URLSearchParams({room,mentionGroup:group,q}),undefined,signal).then(value=>value.members.map((member:{id:string,name:string,role?:string,avatar?:string,online:boolean})=>({...member,user_id:member.id})));
}
export function uploadFile(room:string,file:File,onProgress:(n:number)=>void,signal:AbortSignal,group='',folder='',draft=''):Promise<{file:ChannelFile,message:any}>{return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/files/upload?'+new URLSearchParams({room,name:file.name,...(group?{group}:{}),...(folder?{folder}:{}),...(draft?{draft}:{})}));xhr.setRequestHeader('Content-Type','application/octet-stream');xhr.timeout=0;const abort=()=>xhr.abort();signal.addEventListener('abort',abort,{once:true});const done=()=>signal.removeEventListener('abort',abort);xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total>0)onProgress(Math.round(e.loaded/e.total*100))};xhr.onload=()=>{done();try{const value=JSON.parse(xhr.responseText);if(xhr.status!==200)throw Error(value.error||'上传失败');rememberAttachmentSource(file,value.file.id);resolve(value)}catch(error){reject(error)}};xhr.onerror=xhr.ontimeout=()=>{done();reject(Error('文件上传中断，请检查连接后重试'))};xhr.onabort=()=>{done();reject(new DOMException('上传已取消','AbortError'))};if(signal.aborted){done();reject(new DOMException('上传已取消','AbortError'));return}xhr.send(file)})}


export const maxChatImages=9;
export const isChatImage=(file:File)=>/^image\/(png|jpeg|gif|webp|bmp|x-ms-bmp)$/i.test(file.type)
 ||!file.type&&/\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name);

export type ChatImageAttempt={id:string;files:readonly File[];uploaded:string[];combined:boolean;created:number};

export async function sendChannelChat(
 message:{room:string;group?:string;peer:string;text:string;announcement?:{id:string;group:string}},
 images:readonly File[],attempt:{current:ChatImageAttempt|null},
 onProgress:(file:File,percent:number)=>void,signal:AbortSignal,
){
 if(!images.length)return fileApi('room/message',message,signal);
 let delivery=attempt.current;
 if(!delivery||delivery.files.length!==images.length||delivery.files.some((file,index)=>file!==images[index])){
  const {imageDrafts}=await fileApi('config?'+new URLSearchParams({room:message.room}),undefined,signal);
  delivery={id:crypto.randomUUID(),files:[...images],uploaded:[],combined:!!imageDrafts,created:Date.now()};
  attempt.current=delivery;
 }
 if(delivery.combined&&Date.now()-delivery.created>=55*60*1000){
  delivery.id=crypto.randomUUID();delivery.uploaded=[];delivery.created=Date.now();
 }
 for(const file of images.slice(delivery.uploaded.length)){
  onProgress(file,0);
  const result=await uploadFile(message.room,file,percent=>onProgress(file,percent),signal,message.group,'',delivery.combined?delivery.id:'');
  delivery.uploaded.push(result.file.id);
 }
 if(delivery.combined){
  try{
   return await fileApi('room/message',{...message,imageDraft:{id:delivery.id,files:delivery.uploaded}},signal);
  }catch(error){
   if((error as Error).message==='图片草稿已失效，请重试发送')attempt.current=null;
   throw error;
  }
 }
 // Older hosts publish each upload immediately.
 if(message.text||message.announcement)return fileApi('room/message',message,signal);
}
