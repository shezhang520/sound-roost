import {Parser} from 'htmlparser2';
import {scriptVideoReferences,videoObjectLinks} from './watch-page-script.mjs';

const mediaProperties=new Set(['og:video','og:video:url','og:video:secure_url']);
const inactiveTags=new Set(['template','noscript','svg','math']);
const scriptTypes=new Set(['','text/javascript','application/javascript','module','application/ld+json']);

export function pageVideoReferences(html){
 const video=new Set(),lazy=new Set(),metadata=new Set(),videoIds=new Set(),scripts=[];
 let videoDepth=0,ignoredDepth=0,base='',script=null,scriptSize=0;
 const parser=new Parser({
  onopentag(name,attributes){
   if(inactiveTags.has(name))ignoredDepth++;
   if(ignoredDepth)return;
   if(name==='base'&&!base)base=attributes.href||'';
   const add=(target,value)=>{if(value&&target.size<12)target.add(value)};
   if(name==='video'){
    videoDepth++;
    if(attributes.id&&videoIds.size<128)videoIds.add(attributes.id);
    add(video,attributes.src);
   }
   if(name==='source'&&videoDepth)add(video,attributes.src);
   if(name==='video'||name==='source'&&videoDepth)add(lazy,attributes['data-src']);
   if(name==='meta'&&mediaProperties.has(attributes.property?.toLowerCase()))add(metadata,attributes.content);
   const type=attributes.type?.trim().toLowerCase()||'';
   if(name==='script'&&!attributes.src&&scriptTypes.has(type)&&scripts.length<16)script={type,body:''};
  },
  ontext(value){
   if(!script)return;
   if(script.body.length+value.length>65536||scriptSize+value.length>131072){script=null;return}
   script.body+=value;scriptSize+=value.length;
  },
  onclosetag(name){
   if(inactiveTags.has(name)){ignoredDepth--;return}
   if(!ignoredDepth&&name==='video')videoDepth--;
   if(name==='script'&&script){if(script.body.trim())scripts.push(script);script=null}
  },
 });
 parser.end(html);
 const declared=new Set([...video,...lazy,...metadata]);
 for(const {type,body} of scripts){
  const links=type==='application/ld+json'?videoObjectLinks(body):scriptVideoReferences(body,videoIds,type==='module'?'module':'script');
  for(const url of links)if(declared.size<24)declared.add(url);
 }
 return{base,references:[...declared]};
}
