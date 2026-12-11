export const compactInvitePattern=/^TP([45])-([LPS])-([A-Za-z0-9_-]{30,520})$/i;
const sharedCode=/(?:^|[\s(（【])((?:TP[45]-[LPS]|TP[123])-[A-Za-z0-9_-]{16,520})(?=$|[\s\\.,，。；、）)\]】>])/i;

export function channelInviteInput(value){
 const text=String(value??'').trim();
 if(text.length>4000)return text;
 const code=sharedCode.exec(text)?.[1];
 if(code)return code;
 try{
  const link=new URL(text.replace(/[\\.,，。；、）)\]】>]+$/u,''));
  let compact;
  if(['tongpin:','soundroost:'].includes(link.protocol)&&link.hostname==='join'){
   compact=link.searchParams.get('invite')||link.pathname.replace(/^\/|\/$/g,'');
  }else if(link.protocol==='https:')compact=link.hash.slice(1);
  if(compact&&compactInvitePattern.test(compact))return compact;
 }catch{}
 return text;
}

export const isChannelConnectionInvite=value=>/^(?:(?:tongpin|soundroost):\/\/join(?:[/?]|$)|TP[123]-|TP[45]-[LPS]-)/i.test(value);
export const nativeInviteLink=code=>'soundroost://join/'+code;
export const invitePageKey='tp_invite_landing_page';

export function shareInviteLink(native,short,page=''){
 if(!page)return native;
 try{
  const link=new URL(page);
  if(link.protocol==='https:'&&!link.username&&!link.password){
   link.hash=short;
   return link.href;
  }
 }catch{}
 return native;
}
