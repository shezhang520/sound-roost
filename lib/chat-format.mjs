const uuid='(?:[a-f0-9-]{36}|online-[a-f0-9]{32})';
export const ALL_MEMBERS_ID='all';
export const ALL_MEMBERS_NAME='全体成员';
const userID=new RegExp('^'+uuid+'$');
const markup=new RegExp('\\[@([^\\]\\n]{1,40})\\]\\(tongpin://member/('+uuid+'|'+ALL_MEMBERS_ID+')\\)','g');

/** @param {{name:string,id:number,data?:{text?:string}}|null} reply */
export function encodeChat(text,mentions=[],reply=null){
 let output=String(text);
 for(const item of [...mentions].sort((a,b)=>b.token.length-a.token.length)){
  const all=item.id===ALL_MEMBERS_ID;
  if(!all&&!userID.test(item.id))continue;
  const name=all?ALL_MEMBERS_NAME:item.name.replace(/[\[\]\r\n]/g,'').slice(0,40);
  const escaped=item.token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  output=output.replace(new RegExp(escaped+'(?=$|[\\s，。！？,.!?])','g'),()=>`[@${name}](tongpin://member/${item.id})`);
 }
 if(reply){
  const name=String(reply.name).replace(/[\r\n\[\]]/g,' ').slice(0,40);
  const quote=decodeChat(reply.data?.text||'').text.replace(/\s+/g,' ').slice(0,160)||'📎';
  output=`> ↪ ${name} [#${Number(reply.id)}]\n> ${quote}\n\n${output}`;
 }
 if(output.length>2000)throw Error('引用和提醒加入后超过消息长度，请缩短正文');
 return output;
}

export function decodeChat(value){
 let text=String(value||''),reply=null;
 const match=text.match(/^> ↪ ([^\n]{1,40}) \[#(\d{1,16})\]\n> ([^\n]{0,160})\n\n/);
 if(match){reply={name:match[1],id:Number(match[2]),text:match[3]};text=text.slice(match[0].length)}
 const parts=[];
 let start=0;
 for(const found of text.matchAll(markup)){
  const [,name,id]=found;
  if(id===ALL_MEMBERS_ID&&name!==ALL_MEMBERS_NAME)continue;
  parts.push({text:text.slice(start,found.index)},{text:'@'+name,id});
  start=found.index+found[0].length;
 }
 parts.push({text:text.slice(start)});
 return {text:parts.map(part=>part.text).join(''),parts,reply};
}

export function chatMentionKind(parts,recipient,mentionAll){
 if(mentionAll===true&&parts.some(part=>part.id===ALL_MEMBERS_ID))return 'mention-all';
 if(recipient&&parts.some(part=>part.id===recipient))return 'mention';
 return null;
}
export class InputHistory{
 constructor(items=[]){this.items=items.slice(-30);this.index=null;this.draft=''}
 push(text){if(text.trim()&&this.items.at(-1)!==text)this.items.push(text);this.items=this.items.slice(-30);this.reset()}
 reset(){this.index=null;this.draft=''}
 move(direction,current){if(direction<0){if(this.index===null){if(current!==''||!this.items.length)return null;this.draft=current;this.index=this.items.length}this.index=Math.max(0,this.index-1);return this.items[this.index]}if(this.index===null)return null;this.index++;if(this.index>=this.items.length){const draft=this.draft;this.reset();return draft}return this.items[this.index]}
}
