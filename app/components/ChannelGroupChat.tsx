'use client';

import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Clock,FolderOpen,Hash,Image as ImageIcon,Megaphone,Paperclip,X} from 'lucide-react';
import {decodeChat} from '../../lib/chat-format.mjs';
import {fileApi,isChatImage,searchMentionMembers,sendChannelChat,uploadFile,type ChatImageAttempt} from '../../lib/client-files';
import {profileMessage} from '../../lib/room-profile';
import {tr as t} from '../../lib/language.mjs';
import {ChatComposer,useChatImageDraft} from './ChatComposer';
import {ChatMessage,type ChatEntry} from './ChatMessage';
import type {FileActions} from './ChatAttachments';
import type {AnnouncementLink} from './AnnouncementCitation';
import {revealChatMessage,type MessageLocation} from './MessageJump';
import {mergeChannelChat,recentChannelChat} from '../../lib/channel-chat-feed';

export function ChannelGroupChat({room,roomName,group,name,peer,account,user,peers,canMentionAll,announcementQuote,onClearAnnouncement,onFiles,onHistory,onClose,onError,location,...files}:{
 room:string,roomName:string,group:string,name:string,peer:string,account:string,user:string,
 location?:MessageLocation,canMentionAll:boolean,
 peers:{user_id:string,name:string}[],announcementQuote?:AnnouncementLink&{title:string},onClearAnnouncement:(id:string)=>void,onFiles:()=>void,onHistory:()=>void,onClose:()=>void,onError:(message:string)=>void
}&FileActions){
 const [rows,setRows]=useState<ChatEntry[]>([]),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reply,setReply]=useState<ChatEntry|null>(null),[upload,setUpload]=useState<{name:string,percent:number}|null>(null),[context,setContext]=useState<ChatEntry[]|null>(null);
 const input=useRef<HTMLTextAreaElement>(null),fileInput=useRef<HTMLInputElement>(null),imageInput=useRef<HTMLInputElement>(null),scroll=useRef<HTMLDivElement>(null);
 const uploadAbort=useRef<AbortController|null>(null),cursor=useRef<number|null>(null),clock=useRef(0),serial=useRef(0),through=useRef(0),marked=useRef(0),nearEnd=useRef(true),markJob=useRef(false);
 const imageDraft=useChatImageDraft(room+':'+group+':'+account,onError);
 const imageDelivery=useRef<ChatImageAttempt|null>(null);
 const target=useRef(0),contextOpen=useRef(false);
 const params=(value:Record<string,string>={})=>new URLSearchParams({room,group,...value});
 const findMembers=useCallback((query:string,signal:AbortSignal)=>searchMentionMembers(room,group,query,signal),[room,group]);
 const activity=()=>window.dispatchEvent(new Event('tongpin-channel-activity'));
 function mark(){
  const foreground=(window as any).__tongpinNativeForeground;
  if(!scroll.current||markJob.current||contextOpen.current||!nearEnd.current||through.current<=marked.current||document.hidden||!(foreground??document.hasFocus()))return;
  const id=through.current;
  markJob.current=true;
  void fileApi('room/chat-read',{room,group,through:id}).then(value=>{
   marked.current=id;
   if(Number.isInteger(value.groupUnread)&&Number.isInteger(value.unread))window.dispatchEvent(new CustomEvent('tongpin-channel-read',{detail:{room,group,groupUnread:value.groupUnread,unread:value.unread}}));
   else activity();
   return true;
  }).catch(()=>false).then(success=>{markJob.current=false;if(success)mark()});
 }
 const displayed=(context??rows).filter(row=>!profileMessage(row));
 const last=rows.reduce((latest,row)=>profileMessage(row)?latest:Math.max(latest,row.id),0);
 useLayoutEffect(()=>{
  through.current=Math.max(through.current,last);
  if(!contextOpen.current&&nearEnd.current&&scroll.current){scroll.current.scrollTop=scroll.current.scrollHeight;mark()}
 },[last]);
 useEffect(()=>{
  if(!location||location.room!==room||location.group!==group){
   target.current=0;contextOpen.current=false;setContext(null);return;
  }
  const id=location.id;
  target.current=id;nearEnd.current=false;contextOpen.current=true;
  if(revealChatMessage(scroll.current,id)){contextOpen.current=!!context;return}
  let active=true;
  void fileApi('room/history?'+params({before:String(id+1),limit:'30'})).then(value=>{
   if(!active)return;
   if(!value.messages.some((row:ChatEntry)=>row.id===id)){contextOpen.current=false;onError(t('这条消息已删除或无法查看'));return}
   setContext(value.messages);
  }).catch(error=>{if(active){contextOpen.current=false;onError(t(error.message))}});
  return()=>{active=false};
 },[location?.request,room,group]);
 useLayoutEffect(()=>{if(context&&target.current)revealChatMessage(scroll.current,target.current)},[context]);
 function latest(){
  target.current=0;setContext(null);contextOpen.current=false;nearEnd.current=true;
  requestAnimationFrame(()=>{if(scroll.current){scroll.current.scrollTop=scroll.current.scrollHeight;mark()}});
 }
 useEffect(()=>{
  const epoch=++serial.current;let stopped=false,timer:ReturnType<typeof setTimeout>;
  let early:any[]=[];
  const abort=new AbortController();
  const live=(event:Event)=>{
   const entry=(event as CustomEvent).detail;
   if(entry?.room_id!==room||(entry.group_id||'')!==group)return;
   if(cursor.current===null)early=[...early.slice(-63),entry];
   else setRows(previous=>mergeChannelChat(previous,[entry],400));
  };
  const tick=async()=>{
   try{
    if(document.hidden&&cursor.current!==null)return;
    if(cursor.current===null){
     const history=await recentChannelChat(account,room,group);
     if(stopped)return;
     cursor.current=history.cursor;clock.current=history.now-Date.now();
     setRows(mergeChannelChat(history.messages,early.filter(event=>event.id>history.cursor),400));early=[];
     setMore(history.hasMore);setLoading(false);
    }else{
     const value=await fileApi('room/chat-feed?'+params({after:String(cursor.current)}),undefined,abort.signal);
     if(stopped)return;
     cursor.current=value.cursor;clock.current=value.now-Date.now();
     if(value.events.length){
      for(const event of value.events){
       if(event.type==='history-clear')window.dispatchEvent(new CustomEvent('tongpin-history-clear',{detail:event.data}));
      }
      setRows(previous=>mergeChannelChat(previous,value.events,400));
     }else mark();
    }
    setError('');
   }catch(e){if(!stopped){setLoading(false);setError(t((e as Error).message))}}
   finally{if(!stopped)timer=setTimeout(tick,document.hidden?7000:2800)}
  };
  window.addEventListener('focus',mark);window.addEventListener('tongpin-foreground',mark);document.addEventListener('visibilitychange',mark);
  window.addEventListener('tongpin-chat-event',live);
  void tick();
  return()=>{stopped=true;abort.abort();clearTimeout(timer);if(serial.current===epoch)serial.current++;uploadAbort.current?.abort();window.removeEventListener('focus',mark);window.removeEventListener('tongpin-foreground',mark);document.removeEventListener('visibilitychange',mark);window.removeEventListener('tongpin-chat-event',live);};
 },[room,group,peer,account]);
 async function older(){
  if(loading||!rows.length)return;
  setLoading(true);const epoch=serial.current;
  try{
   const value=await fileApi('room/history?'+params({before:String(rows[0].id),limit:'50'}));
   if(epoch!==serial.current)return;
   const node=scroll.current,before=node?.scrollHeight||0;nearEnd.current=false;
   setRows(previous=>[...new Map([...value.messages,...previous].map((row:ChatEntry)=>[row.id,row])).values()].slice(0,400) as ChatEntry[]);
   setMore(value.hasMore);
   requestAnimationFrame(()=>{if(node)node.scrollTop+=node.scrollHeight-before});
  }catch(e){onError((e as Error).message)}
  finally{if(epoch===serial.current)setLoading(false)}
 }
 function selectFiles(list:FileList|null){
  const items=Array.from(list||[]);
  imageDraft.add(items.filter(isChatImage));
  const files=items.filter(file=>!isChatImage(file));
  if(files.length)void sendFiles(files);
  input.current?.focus();
 }
 async function sendFiles(list:FileList|File[]|null){
  if(!list?.length||uploadAbort.current)return;
  const controller=new AbortController();uploadAbort.current=controller;
  try{
   for(const file of Array.from(list)){
    setUpload({name:file.name,percent:0});
    const result=await uploadFile(room,file,percent=>setUpload({name:file.name,percent}),controller.signal,group);
    if(controller.signal.aborted)return;
    nearEnd.current=true;
    setRows(previous=>previous.some(row=>row.id===result.message.id)?previous:[...previous.slice(-399),result.message]);
    activity();
   }
  }catch(e){if((e as Error).name!=='AbortError')onError((e as Error).message)}
  finally{if(uploadAbort.current===controller)uploadAbort.current=null;setUpload(null);if(fileInput.current)fileInput.current.value='';if(imageInput.current)imageInput.current.value=''}
 }
 const recall=useCallback(async(id:number)=>{
  const value=await fileApi('room/recall',{room,group,peer,id});
  const update=(list:ChatEntry[])=>list.map(row=>row.id===id?{...row,data:value.message.data}:row);
  setRows(update);setContext(list=>list&&update(list));activity();
 },[room,group,peer]);
 const replyTo=useCallback((message:ChatEntry)=>{setReply(message);input.current?.focus()},[]);
 const jump=useCallback((id:number)=>scroll.current?.querySelector('[data-message-id="'+id+'"]')?.scrollIntoView({block:'nearest'}),[]);
 return <section className="workspace-text-chat" aria-label={name} onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()}} onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();selectFiles(e.dataTransfer.files)}}}>
  <header className="workspace-chat-header"><span><Hash size={20}/></span><div><small>{roomName}</small><h2>{name}</h2></div><button className="icon-btn" aria-label={t('本服务器文件')} title={t('本服务器文件')} onClick={onFiles}><FolderOpen size={17}/></button><button className="icon-btn" aria-label={t('频道聊天记录')} title={t('频道聊天记录')} onClick={onHistory}><Clock size={17}/></button><button className="icon-btn" aria-label={t('收起聊天')} title={t('收起聊天')} onClick={onClose}><X size={17}/></button></header>
  <div ref={scroll} className="workspace-chat-scroll" aria-busy={loading} onScroll={e=>{const el=e.currentTarget;nearEnd.current=el.scrollHeight-el.scrollTop-el.clientHeight<88;if(nearEnd.current)mark()}}>
   {context?<button className="text-button workspace-older inbox-chat-latest" onClick={latest}>{t('返回最新消息')}</button>:more&&<button className="text-button workspace-older" disabled={loading} onClick={()=>void older()}>{t('加载更早的记录')}</button>}
   {displayed.map(row=><ChatMessage key={row.id} room={room} message={row} own={row.user_id===user} self={user} quoted={(context??rows).find(entry=>entry.id===decodeChat(row.data.text).reply?.id)} onReply={replyTo} onJump={jump} supported offset={clock.current} onRecall={recall} onError={onError} {...files} onPreview={file=>files.onPreview(file,displayed.flatMap(row=>row.data.attachments||[]))}/>)}
   {!rows.length&&!loading&&!error&&<div className="workspace-chat-empty"><Hash size={36}/><h3>{name}</h3><p>{t('这是这个文字分组的起点。')}</p></div>}
   {error&&<p role="status" className="workspace-list-empty">{error}</p>}
  </div>
  <footer className="workspace-chat-compose">
   <input type="file" multiple hidden ref={fileInput} onChange={e=>{selectFiles(e.target.files);e.target.value=''}}/><input type="file" multiple accept="image/*" hidden ref={imageInput} onChange={e=>{selectFiles(e.target.files);e.target.value=''}}/>
   <div className="attachment-tools"><button disabled={!!upload} onClick={()=>fileInput.current?.click()}><Paperclip size={16}/>{t('文件')}</button><button disabled={!!upload} onClick={()=>imageInput.current?.click()}><ImageIcon size={16}/>{t('图片')}</button></div>
   {upload&&<div className="upload-progress" role="status"><span>{upload.name} · {upload.percent}%</span><progress aria-label={t('文件上传进度')} value={upload.percent} max={100}/><button className="icon-btn" aria-label={t('取消上传')} onClick={()=>uploadAbort.current?.abort()}><X size={15}/></button></div>}
   {announcementQuote&&<div className="reply-draft"><Megaphone size={15}/><strong>{t('公告引用')}</strong><span>{announcementQuote.title||t('频道公告')}</span><button aria-label={t('取消引用公告')} onClick={()=>onClearAnnouncement(announcementQuote.id)}><X size={14}/></button></div>}
   <ChatComposer room={room+':'+group} account={account} peers={peers} findMembers={findMembers} input={input} allowEmpty={!!announcementQuote} canMentionAll={canMentionAll} imageDraft={imageDraft} onSend={async (text,images)=>{
    const announcement=announcementQuote&&{id:announcementQuote.id,group:announcementQuote.group};
    if(!images.length)await fileApi('room/message',{room,group,peer,text,announcement});
    else {
     if(uploadAbort.current)throw Error(t('请等待当前文件上传完成'));
     const controller=new AbortController();uploadAbort.current=controller;
     try{
      await sendChannelChat({room,group,peer,text,announcement},images,imageDelivery,
       (file,percent)=>setUpload({name:file.name,percent}),controller.signal);
      imageDelivery.current=null;
     }finally{if(uploadAbort.current===controller){uploadAbort.current=null;setUpload(null)}}
    }
    if(announcement)onClearAnnouncement(announcement.id);
    nearEnd.current=true;activity();
   }} onFiles={value=>void sendFiles(value)} onEmoji={()=>{input.current?.focus();void window.tongpin?.emoji().catch(e=>onError(e.message))}} onError={onError} reply={reply} onClearReply={()=>setReply(null)}/>
  </footer>
 </section>;
}
