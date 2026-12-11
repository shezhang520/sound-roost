const urlStart=/(?:https?:\/\/|\bwww\.)/gi;
const terminator=/[\s<>"'`\u0000-\u001f\u007f，。！？；：、（）【】《》「」『』“”‘’\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export function parseChatLink(value){
 if(typeof value!=='string'||value.length>2048||!(/^(?:https?:\/\/|www\.)/i.test(value)))return null;
 try{
  const url=new URL(/^www\./i.test(value)?'https://'+value:value);
  return /^https?:$/.test(url.protocol)&&url.hostname&&!url.username&&!url.password?url:null;
 }catch{return null}
}

export function splitChatLinks(value){
 const parts=[];
 let cursor=0;
 for(const match of value.matchAll(urlStart)){
  const start=match.index;
  if(start<cursor||/[a-z\d_@/]/i.test(value[start-1]||''))continue;
  let end=start+match[0].length,depth=0;
  for(;end<value.length&&!terminator.test(value[end]);end++){
   if(value[end]==='(')depth++;
   if(value[end]===')'&&--depth<0)break;
  }
  const label=value.slice(start,end).replace(/[.,!?;:]+$/,'');
  const url=parseChatLink(label);
  if(!url)continue;
  if(start>cursor)parts.push({text:value.slice(cursor,start)});
  parts.push({text:label,href:url.href});
  cursor=start+label.length;
 }
 if(cursor<value.length)parts.push({text:value.slice(cursor)});
 return parts;
}
