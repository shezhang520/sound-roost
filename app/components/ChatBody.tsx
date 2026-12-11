'use client';
import {ExternalLink,Link2} from 'lucide-react';
import {ALL_MEMBERS_ID,ALL_MEMBERS_NAME,decodeChat} from '../../lib/chat-format.mjs';
import {splitChatLinks} from '../../lib/chat-links.mjs';
import {tr as t} from '../../lib/language.mjs';

function LinkPreview({href}:{href:string}){
 const {hostname,pathname}=new URL(href);
 return <div className="chat-link-preview">
  <span className="chat-link-mark"><Link2 size={17}/></span>
  <div><a href={href} target="_blank" rel="noopener noreferrer" title={href}>{hostname}<ExternalLink size={12}/></a>
   {pathname!=='/'&&<small>{pathname}</small>}
  </div>
 </div>;
}

export function ChatBody({text,self='',mentionAll,quoted,onJump,previews=true}:{text:string,self?:string,mentionAll?:boolean,quoted?:any,onJump?:(id:number)=>void,previews?:boolean}){
 const value=decodeChat(text);
 const runs=value.parts.map(part=>part.id?[]:splitChatLinks(part.text));
 const first=runs.flat().find(run=>run.href)?.href;
 return <>
  {value.reply&&<button type="button" className="quoted-message" onClick={()=>onJump?.(value.reply!.id)}>
   <strong>↪ {quoted?.name||value.reply.name}</strong>
   <span>{quoted?.data?.recalled?t('这条消息已被撤回'):quoted?decodeChat(quoted.data.text).text||t('附件'):value.reply.text}</span>
  </button>}
  <p>{value.parts.map((part,index)=>{
   if(part.id===ALL_MEMBERS_ID){
    const label='@'+t(ALL_MEMBERS_NAME);
    return mentionAll?<span key={index} className="chat-mention mention-all" data-mention={ALL_MEMBERS_ID}>{label}</span>:<span key={index}>{label}</span>;
   }
   return part.id?<span key={index} className={'chat-mention'+(part.id===self?' is-me':'')} data-mention={part.id}>{part.text}</span>:<span key={index}>
    {runs[index].map((run,i)=>run.href?<a key={i} className="chat-link" href={run.href} target="_blank" rel="noopener noreferrer" title={run.href}>{run.text}</a>:run.text)}
   </span>;
  })}</p>
  {previews&&first&&<LinkPreview key={first} href={first}/>}
 </>;
}
