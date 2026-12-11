'use client';

import {useEffect,useRef,useState,type RefObject} from 'react';
import {Send,Smile,Users,X} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {nativeClipboardImage} from '../../lib/attachment-bridge';
import {isChatImage,maxChatImages} from '../../lib/client-files';
import {ALL_MEMBERS_ID,ALL_MEMBERS_NAME,decodeChat,encodeChat,InputHistory} from '../../lib/chat-format.mjs';

type Person={user_id:string,name:string,role?:string,avatar?:string,online?:boolean};
type SelectedMention={token:string,id:string,name:string};
type DraftImage={id:string;file:File};

export function useChatImageDraft(key:string,onError:(message:string)=>void){
 const [items,setItems]=useState<DraftImage[]>([]);
 const current=useRef<DraftImage[]>([]);
 useEffect(()=>{current.current=[];setItems([])},[key]);
 function replace(value:DraftImage[]){current.current=value;setItems(value)}
 function add(files:readonly File[]){
  if(!files.length)return;
  const space=Math.max(0,maxChatImages-current.current.length);
  if(files.length>space)onError(t('一条消息最多可以带 {0} 张图片',maxChatImages));
  replace([...current.current,...files.slice(0,space).map(file=>({id:crypto.randomUUID(),file}))]);
 }
 function remove(ids:string[]){replace(current.current.filter(image=>!ids.includes(image.id)))}
 return {items,add,remove};
}

function DraftThumbnail({image,onRemove,disabled}:{image:DraftImage;onRemove:()=>void;disabled:boolean}){
 const [url,setURL]=useState('');
 useEffect(()=>{
  const preview=URL.createObjectURL(image.file);
  setURL(preview);
  return()=>URL.revokeObjectURL(preview);
 },[image.file]);
 return <div className="chat-image-draft" title={image.file.name}>
  {url&&<img src={url} alt={image.file.name}/>}
  <button type="button" disabled={disabled} aria-label={t('移除图片')+' '+image.file.name} onClick={onRemove}><X size={14}/></button>
 </div>;
}

type Props={
 room:string,account:string,peers:Person[],input:RefObject<HTMLTextAreaElement|null>,
 imageDraft?:ReturnType<typeof useChatImageDraft>,onSend:(text:string,images:File[])=>Promise<void>,onFiles:(files:File[])=>void,onEmoji:()=>void,onError:(text:string)=>void,
 reply:{name:string,id:number,data?:{text?:string}}|null,onClearReply:()=>void,allowEmpty?:boolean,canMentionAll?:boolean,
 findMembers?:(query:string,signal:AbortSignal)=>Promise<Person[]>
};

export function ChatComposer({room,account,peers,input,imageDraft,onSend,onFiles,onEmoji,onError,reply,onClearReply,allowEmpty=false,canMentionAll=false,findMembers}:Props){
 const [text,setText]=useState(''),[query,setQuery]=useState<string|null>(null),[selected,setSelected]=useState(0);
 const [mentions,setMentions]=useState<SelectedMention[]>([]),[sending,setSending]=useState(false);
 const history=useRef(new InputHistory()),identity=useRef('');
 const key='tp_input_history:'+account+':'+room;
 const [found,setFound]=useState<{key:string,query:string,people:Person[]}|null>(null);
 const match=found?.key===key&&found.query===query?found.people:null;
 const people=[...new Map((match??peers).filter(person=>person.role!=='robot').map(person=>[person.user_id,person])).values()];
 const allName=t(ALL_MEMBERS_NAME),search=query?.toLowerCase();
 const candidates:Person[]=canMentionAll?[{user_id:ALL_MEMBERS_ID,name:allName},...people]:people;
 const choices=search===undefined?[]:candidates.filter(person=>
  person.name.toLowerCase().includes(search)||person.user_id===ALL_MEMBERS_ID&&ALL_MEMBERS_NAME.includes(search)).slice(0,8);

 useEffect(()=>{
  identity.current=key;
  let rows:unknown=[];
  try{rows=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  history.current=new InputHistory(Array.isArray(rows)?rows.filter(row=>typeof row==='string'):[]);
  setText('');setMentions([]);setQuery(null);setSending(false);onClearReply();
 },[key]);
 useEffect(()=>{
  if(query===null||!findMembers)return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   void findMembers(query,controller.signal).then(people=>{
    if(!controller.signal.aborted){setFound({key,query,people});setSelected(0)}
   }).catch(()=>{});
  },query?160:0);
  return()=>{clearTimeout(timer);controller.abort()};
 },[key,query,findMembers]);

 function changed(value:string,caret:number){
  history.current.reset();
  setText(value);
  const match=value.slice(0,caret).match(/(?:^|\s)@([^@\s]{0,24})$/);
  setQuery(match?.[1]??null);
  setSelected(0);
  setMentions(items=>items.filter(item=>value.includes(item.token)));
 }
 function mention(person:Person){
  const caret=input.current?.selectionStart??text.length;
  const match=text.slice(0,caret).match(/@[^@\s]{0,24}$/),start=match?caret-match[0].length:caret;
  const duplicate=person.user_id!==ALL_MEMBERS_ID&&(person.name===allName&&canMentionAll||people.filter(p=>p.name===person.name).length>1);
  const token='@'+person.name+(duplicate?'#'+person.user_id.slice(-4):'');
  setText(text.slice(0,start)+token+' '+text.slice(caret));
  setMentions(items=>[...items.filter(item=>item.token!==token),{token,id:person.user_id,name:person.name}]);
  setQuery(null);
  requestAnimationFrame(()=>{input.current?.focus();input.current?.setSelectionRange(start+token.length+1,start+token.length+1)});
 }
 async function send(){
  if(sending||!allowEmpty&&!text.trim()&&!imageDraft?.items.length)return;
  const current=text,owner=identity.current,timeline=history.current,images=imageDraft?.items??[];
  setSending(true);
  try{
   const permitted=canMentionAll?mentions:mentions.filter(item=>item.id!==ALL_MEMBERS_ID);
   await onSend(encodeChat(current,permitted,reply),images.map(image=>image.file));
   timeline.push(current);
   try{localStorage.setItem(key,JSON.stringify(timeline.items))}catch{}
   if(identity.current===owner){imageDraft?.remove(images.map(image=>image.id));setText('');setMentions([]);setQuery(null);onClearReply()}
  }catch(error){onError((error as Error).message)}
  finally{if(identity.current===owner)setSending(false)}
 }

 return <div className="composer-wrap">
  {reply&&<div className="reply-draft"><strong>{t('回复')} {reply.name}</strong><span>{decodeChat(reply.data?.text||'').text.slice(0,100)||t('附件')}</span><button aria-label={t('取消引用')} onClick={onClearReply}><X size={14}/></button></div>}
  {query!==null&&<div className="mention-picker" role="listbox" aria-label={t('选择要提醒的成员')}>
   {choices.length?choices.map((person,index)=>{
    const all=person.user_id===ALL_MEMBERS_ID;
    return <button type="button" role="option" aria-selected={selected===index} className={all?'mention-all-option':undefined} key={person.user_id}
     onMouseDown={event=>event.preventDefault()} onClick={()=>mention(person)}>
     <span aria-hidden="true">{all?<Users size={16}/>:person.avatar?<img src={person.avatar} alt=""/>:person.name.slice(0,1)}</span>
     <strong>{all?'@'+person.name:person.name}</strong><small>{all?t('通知可访问此房间的频道成员'):person.online===false?t('离线')+' · '+person.user_id.slice(-6):person.user_id.slice(-6)}</small>
    </button>;
   }):<small>{t('没有匹配的成员')}</small>}
  </div>}
  {!!imageDraft?.items.length&&<div className="chat-image-drafts" aria-label={t('待发送图片')}>
   {imageDraft.items.map(image=><DraftThumbnail key={image.id} image={image} disabled={sending} onRemove={()=>imageDraft.remove([image.id])}/>)}
  </div>}
  <form className="composer" onSubmit={event=>{event.preventDefault();void send()}}>
   <textarea ref={input} aria-label={t('输入聊天消息')} placeholder={t('分享点什么…')} value={text} maxLength={2000} disabled={sending}
    onChange={event=>changed(event.target.value,event.target.selectionStart)}
    onPaste={event=>{
     const transfer=event.clipboardData;
     const items=Array.from(transfer.items||[]).filter(item=>item.kind==='file').flatMap(item=>item.getAsFile()||[]);
     const incoming=transfer.files.length?Array.from(transfer.files):items;
     if(!incoming.length){
      if(imageDraft&&!transfer.getData('text/plain')){
       const current=identity.current;
       void nativeClipboardImage().then(file=>{if(file&&current===identity.current)imageDraft.add([file]);});
      }
      return;
     }
     event.preventDefault();
     if(!imageDraft){onFiles(incoming);return;}
     imageDraft.add(incoming.filter(isChatImage));
     const files=incoming.filter(file=>!isChatImage(file));
     if(files.length)onFiles(files);
    }}
    onBlur={()=>setTimeout(()=>setQuery(null),120)} onKeyDown={event=>{
     if(event.nativeEvent.isComposing)return;
     if(query!==null&&choices.length&&['ArrowUp','ArrowDown','Enter','Escape'].includes(event.key)){
      event.preventDefault();
      if(event.key==='Escape')setQuery(null);
      else if(event.key==='Enter')mention(choices[selected%choices.length]);
      else setSelected(value=>(value+(event.key==='ArrowUp'?-1:1)+choices.length)%choices.length);
      return;
     }
     if(event.key==='Escape'){setQuery(null);return}
     if(!event.altKey&&!event.ctrlKey&&!event.shiftKey&&['ArrowUp','ArrowDown'].includes(event.key)){
      const value=history.current.move(event.key==='ArrowUp'?-1:1,text);
      if(value!==null){
       event.preventDefault();setText(value);setMentions([]);
       requestAnimationFrame(()=>input.current?.setSelectionRange(value.length,value.length));
      }
     }
     if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void send()}
    }}/>
   <div><button type="button" aria-label={t('添加表情')} onClick={onEmoji}><Smile size={18}/></button>
    <small>{t('Enter 发送')} · ↑</small><button className="send-button" aria-label={t('发送消息')} disabled={sending||!allowEmpty&&!text.trim()&&!imageDraft?.items.length}><Send size={15}/></button></div>
  </form>
 </div>;
}
