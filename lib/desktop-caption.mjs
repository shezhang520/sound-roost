/** @typedef {'date'|'time'|'city'|'weather'|'settings'|'join'|'friends'} BuiltinShortcut */
/** @typedef {`widget:${string}`} WidgetId */
/** @typedef {BuiltinShortcut|WidgetId} Shortcut */
/** @typedef {{position:'off'|'left'|'right',offset:number,sitting:boolean}} CaptionPet */
/** @typedef {{kind:'feed',url:string,field:string,interval:number}} FeedDefinition */
/** @typedef {{title:string}&({kind:'countdown',endAt:number}|{kind:'text',text:string}|FeedDefinition)} WidgetDefinition */
/** @typedef {WidgetDefinition&{id:WidgetId}} CaptionWidget */
/** @typedef {{left:Shortcut[],right:Shortcut[],pet:CaptionPet,widgets:CaptionWidget[]}} CaptionLayout */

export const captionLimit=6;
export const widgetLimit=24;
export const widgetFormat='tongpin-title-widget-v1';
const defaults={left:['date','time'],right:['city','weather']};
const allowed=new Set([...defaults.left,...defaults.right,'settings','join','friends']);
const widgetId=/^widget:[0-9a-f-]{36}$/i;
const textValue=(value,limit)=>typeof value==='string'?value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,limit):'';

/** @returns {WidgetDefinition|null} */
export function normalizeWidget(value){
 const title=textValue(value?.title,32);
 if(!title)return null;
 if(value.kind==='countdown'){
  const endAt=value.endAt;
  if(Number.isSafeInteger(endAt)&&endAt>0&&endAt<=Date.UTC(9999,11,31))return {title,kind:'countdown',endAt};
 }
 if(value.kind==='text'){
  const text=textValue(value.text,60);
  if(text)return {title,kind:'text',text};
 }
 if(value.kind==='feed'){
  const field=typeof value.field==='string'?value.field.trim():'';
  if(field.length>128||field&&!/^[\w-]+(?:\.[\w-]+){0,11}$/.test(field))return null;
  if(typeof value.url!=='string'||value.url.length>2048)return null;
  try{
   const url=new URL(value.url);
   if(url.protocol!=='https:'||url.username||url.password||url.port||!url.hostname.includes('.')||url.hash)return null;
   const interval=Number.isInteger(value.interval)?Math.max(60,Math.min(3600,value.interval)):300;
   return {title,kind:'feed',url:url.href,field,interval};
  }catch{return null}
 }
 return null;
}

export function feedValue(data,field){
 for(const key of field?field.split('.'):[]){
  if(!data||typeof data!=='object'||!Object.hasOwn(data,key))return null;
  data=data[key];
 }
 if(typeof data==='string')return textValue(data,80)||null;
 return typeof data==='boolean'||typeof data==='number'&&Number.isFinite(data)?String(data):null;
}

/** @returns {WidgetDefinition|null} */
export function importCaptionWidget(value){
 if(value?.format!==widgetFormat)return null;
 const endAt=typeof value.endAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(value.endAt)
  ?Date.parse(value.endAt):value.endAt;
 return normalizeWidget({...value,endAt});
}

export function countdownLabel(endAt,now){
 const seconds=Math.max(0,Math.ceil((endAt-now)/1000));
 const days=Math.floor(seconds/86400);
 const rest=[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(value=>String(value).padStart(2,'0')).join(':');
 return {seconds,days,rest};
}

/** @returns {CaptionLayout} */
export function normalizeCaption(value){
 if(Array.isArray(value?.items)&&!Array.isArray(value.left)&&!Array.isArray(value.right))value={left:[],right:value.items};
 if(!Array.isArray(value?.left)||!Array.isArray(value?.right))value=defaults;
 const widgets=[], ids=new Set();
 for(const item of Array.isArray(value.widgets)?value.widgets:[]){
  if(widgets.length>=widgetLimit)break;
  if(typeof item?.id!=='string'||!widgetId.test(item.id)||ids.has(item.id))continue;
  const widget=normalizeWidget(item);
  if(widget){ids.add(item.id);widgets.push({...widget,id:item.id})}
 }
 const used=new Set();
 const clean=items=>items.filter(id=>{
  if(used.size>=captionLimit||!allowed.has(id)&&!ids.has(id)||used.has(id))return false;
  used.add(id);
  return true;
 });
 const position=value.pet?.position;
 const offset=value.pet?.offset;
 return {
  left:clean(value.left),right:clean(value.right),widgets,
  pet:{
   position:position==='left'||position==='right'?position:'off',
   offset:Number.isFinite(offset)?Math.max(0,Math.min(100,Math.round(offset))):50,
   sitting:value.pet?.sitting===true,
  },
 };
}
