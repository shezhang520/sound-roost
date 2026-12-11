import {feedValue} from '../lib/desktop-caption.mjs';
import {robotFetch} from './robot-net.mjs';

const maxBody = 256 * 1024;

export class CaptionFeeds {
 constructor(fetcher=robotFetch, now=Date.now){
  this.fetcher=fetcher;
  this.now=now;
  this.cache=new Map();
 }

 retain(layout){
  const active=new Map(layout.widgets.filter(widget=>widget.kind==='feed'&&
   (layout.left.includes(widget.id)||layout.right.includes(widget.id))).map(widget=>[widget.id,this.key(widget)]));
  for(const [id,entry] of this.cache){
   if(active.get(id)===entry.key)continue;
   entry.controller?.abort();
   this.cache.delete(id);
  }
 }

 key(widget){return JSON.stringify([widget.url,widget.field,widget.interval])}

 async read(widget){
  const key=this.key(widget);
  let entry=this.cache.get(widget.id);
  if(entry?.key!==key){
   entry?.controller?.abort();
   entry={key,value:null,updatedAt:null,nextAt:0,error:false};
   this.cache.set(widget.id,entry);
  }
  if(entry.pending)return entry.pending;
  if(this.now()<entry.nextAt)return this.result(entry);
  const controller=new AbortController();
  entry.controller=controller;
  entry.pending=this.fetch(widget,controller).then(value=>{
   entry.value=value;
   entry.updatedAt=this.now();
   entry.error=false;
  }).catch(()=>{entry.error=true}).then(()=>{
   entry.nextAt=this.now()+1000*widget.interval;
   return this.result(entry);
  }).finally(()=>{entry.pending=null;entry.controller=null});
  return entry.pending;
 }

 result({value,updatedAt,nextAt,error}){return {value,updatedAt,nextAt,error}}

 async fetch(widget,controller){
  const hostname=new URL(widget.url).hostname;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(8000)]);
  const response=await this.fetcher(widget.url,{signal,freshConnection:true,redirects:2,
   allowHost:host=>host===hostname,headers:{Accept:'application/json','Accept-Encoding':'identity'}});
  try{
   const chunks=[];
   let size=0;
   for await(const chunk of response){
    size+=chunk.length;
    if(size>maxBody)throw Error('标题栏数据过大');
    chunks.push(chunk);
   }
   const value=feedValue(JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,'')),widget.field);
   if(value===null)throw Error('找不到可显示的字段');
   return value;
  }finally{response.destroy()}
 }

 close(){
  for(const entry of this.cache.values())entry.controller?.abort();
  this.cache.clear();
 }
}
