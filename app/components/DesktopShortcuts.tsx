'use client';

import {useEffect,useRef,useState,type CSSProperties,type DragEvent,type ReactNode} from 'react';
import {ArrowLeft,ArrowRight,AudioLines,CalendarDays,Check,CircleHelp,Clock3,CloudSun,Download,Globe2,Inbox,Link2,LockKeyhole,MapPin,Minus,Plus,RotateCcw,Settings,Square,Timer,Trash2,Type,Upload,Users,X} from 'lucide-react';
import {captionLimit,importCaptionWidget,normalizeCaption,normalizeWidget,widgetFormat,widgetLimit,type BuiltinShortcut,type CaptionLayout,type CaptionPet,type CaptionWidget,type Shortcut,type WidgetDefinition} from '../../lib/desktop-caption.mjs';
import {tr as t} from '../../lib/language.mjs';
import {SkinSprite,type Skin} from './DesktopSkinSprite';
import {CaptionPetLane} from './DesktopCaptionPet';
import {LoadingRing} from './LoadingRing';

export const shortcuts={
 date:{label:'日期',icon:CalendarDays},time:{label:'当地时间',icon:Clock3},
 city:{label:'国家与城市',icon:MapPin},weather:{label:'当地天气',icon:CloudSun},
 settings:{label:'全局设置',icon:Settings},join:{label:'加入频道',icon:Link2},friends:{label:'我的好友',icon:Users},
};
export type {CaptionLayout,CaptionPet,Shortcut};
export const isWeatherItem=(id:Shortcut):id is 'date'|'time'|'city'|'weather'=>id==='date'||id==='time'||id==='city'||id==='weather';

type Side='left'|'right';
const sides=['left','right'] as const;
const key='tp-desktop-caption-items-v1';
const dragType='application/x-tongpin-caption-shortcut';
type CaptionBridge=(layout?:CaptionLayout)=>Promise<CaptionLayout>;
const captionBridge=()=>(window.tongpin as unknown as {desktopCaption?:CaptionBridge})?.desktopCaption;

function ShortcutIcon({id,widgets}:{id:Shortcut,widgets:CaptionWidget[]}){
 const widget=widgets.find(item=>item.id===id);
 const Icon=widget?(widget.kind==='countdown'?Timer:widget.kind==='feed'?Globe2:Type):shortcuts[id as BuiltinShortcut]?.icon;
 if(!Icon)return null;
 return <Icon size={15}/>;
}

export function useDesktopShortcuts(enabled:boolean){
 const [layout,setLayout]=useState<CaptionLayout>(()=>normalizeCaption());
 const committed=useRef(layout);
 const revision=useRef(0);
 const queue=useRef<Promise<void>>(Promise.resolve());
 function apply(saved:CaptionLayout){committed.current=saved;setLayout(saved)}
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  try{
   const saved=JSON.parse(localStorage.getItem(key)||'null');
   if(saved)apply(normalizeCaption(Array.isArray(saved)?{items:saved}:saved));
  }catch{}
  const read=()=>{
   const request=revision.current;
   void captionBridge()?.().then(result=>{if(active&&revision.current===request)apply(normalizeCaption(result))}).catch(()=>{});
  };
  read();
  window.addEventListener('tongpin-desktop-bridge-ready',read);
  return()=>{active=false;window.removeEventListener('tongpin-desktop-bridge-ready',read)};
 },[enabled]);
 async function save(layout:CaptionLayout,immediate=false){
  const bridge=captionBridge();
  if(!bridge)throw Error(t('暂时无法保存标题栏布局'));
  const request=++revision.current;
  if(immediate)setLayout(layout);
  const write=queue.current.then(async()=>{
   const saved=normalizeCaption(await bridge(layout));
   committed.current=saved;
   if(revision.current===request)setLayout(saved);
   try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
  });
  queue.current=write.catch(()=>{if(revision.current===request)setLayout(committed.current)});
  return write;
 }
 return {layout,save};
}

function sameLayout(first:CaptionLayout,second:CaptionLayout){
 return first.pet.position===second.pet.position&&first.pet.offset===second.pet.offset&&first.pet.sitting===second.pet.sitting
  &&JSON.stringify(first.widgets)===JSON.stringify(second.widgets)
  &&sides.every(side=>first[side].length===second[side].length&&first[side].every((id,i)=>second[side][i]===id));
}

export function DesktopShortcutSettings({model,title,skin,onSaved}:{model:ReturnType<typeof useDesktopShortcuts>,title:string,skin:Skin|null,onSaved:()=>void}){
 const {layout,save}=model;
 const [edited,setEdited]=useState<CaptionLayout|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const [selected,setSelected]=useState<Shortcut|null>(null),[dragged,setDragged]=useState<Shortcut|null>(null);
 const [dropSlot,setDropSlot]=useState<{side:Side|'library',before?:Shortcut}|null>(null);
 const [creating,setCreating]=useState(false),[kind,setKind]=useState<WidgetDefinition['kind']>('countdown');
 const [widgetTitle,setWidgetTitle]=useState(''),[widgetValue,setWidgetValue]=useState('');
 const [field,setField]=useState(''),[interval,setInterval]=useState(300);
 const widgetInput=useRef<HTMLInputElement>(null);
 const draft=edited??layout;
 const added=[...draft.left,...draft.right];
 const remaining=[...(Object.keys(shortcuts) as BuiltinShortcut[]),...draft.widgets.map(widget=>widget.id)].filter(id=>!added.includes(id));
 const sideOf=(id:Shortcut):Side=>draft.left.includes(id)?'left':'right';
 const name=(id:Shortcut)=>draft.widgets.find(widget=>widget.id===id)?.title??t(shortcuts[id as BuiltinShortcut]?.label??'标题栏插件');
 const icon=(id:Shortcut)=><ShortcutIcon id={id} widgets={draft.widgets}/>;
 const change=(next:CaptionLayout)=>{setEdited(next);setError('')};
 const remove=(id:Shortcut)=>{const side=sideOf(id);change({...draft,[side]:draft[side].filter(item=>item!==id)});setSelected(null)};
 function addWidget(widget:WidgetDefinition|null){
  if(!widget){setError(t('请检查插件名称和内容'));return false}
  if(draft.widgets.length>=widgetLimit){setError(t('已达到标题栏插件上限'));return false}
  const entry:CaptionWidget={...widget,id:`widget:${crypto.randomUUID()}`};
  setEdited(edited=>{
   const current=edited??layout;
   return current.widgets.length>=widgetLimit?current:{...current,widgets:[...current.widgets,entry]};
  });
  setError('');
  return true;
 }
 async function importWidget(file:File){
  try{
   if(file.size>16384)throw Error();
   const widget=importCaptionWidget(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
   if(!widget)throw Error();
   addWidget(widget);
  }catch{setError(t('无法导入标题栏插件，请选择有效的 JSON 文件'))}
 }
 function exportWidget(widget:CaptionWidget){
  const {id:_id,...definition}=widget;
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:widgetFormat,...definition},null,2)],{type:'application/json'}));
  const download=document.createElement('a');download.href=url;download.download='tongpin-title-widget.json';download.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function deleteWidget(id:Shortcut){
  change({...draft,widgets:draft.widgets.filter(widget=>widget.id!==id),left:draft.left.filter(item=>item!==id),right:draft.right.filter(item=>item!==id)});
  if(selected===id)setSelected(null);
 }
 function place(id:Shortcut,side:Side,before?:Shortcut){
  if(id===before||(!added.includes(id)&&added.length>=captionLimit))return;
  const next={...draft,left:draft.left.filter(item=>item!==id),right:draft.right.filter(item=>item!==id)};
  const index=before?next[side].indexOf(before):-1;
  next[side].splice(index===-1?next[side].length:index,0,id);
  change(next);
  setSelected(id);
 }
 function move(id:Shortcut,step:number){
  const side=sideOf(id),items=draft[side],index=items.indexOf(id);
  if(side==='right'&&index===0&&step<0){place(id,'left');return}
  if(side==='left'&&index===items.length-1&&step>0){place(id,'right',draft.right[0]);return}
  place(id,side,items[index+(step<0?-1:2)]);
 }
 function start(event:DragEvent,id:Shortcut){
  if(saving){event.preventDefault();return}
  event.dataTransfer.setData(dragType,id);
  event.dataTransfer.effectAllowed='move';
  setDragged(id);
  setSelected(id);
 }
 function stop(){setDragged(null);setDropSlot(null)}
 function over(event:DragEvent,side:Side|'library',before?:Shortcut){
  if(!dragged||!event.dataTransfer.types.includes(dragType))return;
  const installed=added.includes(dragged);
  if(side==='library'?!installed:!installed&&added.length>=captionLimit){setDropSlot(null);return}
  event.preventDefault();event.stopPropagation();
  event.dataTransfer.dropEffect='move';
  setDropSlot(slot=>slot?.side===side&&slot.before===before?slot:{side,before});
 }
 function leave(event:DragEvent,side:Side|'library'){
  if(event.relatedTarget instanceof Node&&event.currentTarget.contains(event.relatedTarget))return;
  setDropSlot(slot=>slot?.side===side?null:slot);
 }
 function drop(event:DragEvent,side:Side|'library',before?:Shortcut){
  if(!dragged||event.dataTransfer.getData(dragType)!==dragged)return;
  event.preventDefault();event.stopPropagation();
  if(side==='library'){
   if(added.includes(dragged))remove(dragged);
  }else place(dragged,side,before);
  stop();
 }
 async function submit(){
  setError('');setSaving(true);
  try{await save(draft);setEdited(null);onSaved()}
  catch(cause){setError((cause as Error).message||t('暂时无法保存标题栏布局'))}
  finally{setSaving(false)}
 }
 function insertBefore(event:DragEvent,side:Side,index:number){
  const bounds=event.currentTarget.getBoundingClientRect();
  return draft[side][event.clientX<bounds.left+bounds.width/2?index:index+1];
 }
 const selectedSide=selected?sideOf(selected):null;
 const selectedIndex=selectedSide&&selected?draft[selectedSide].indexOf(selected):-1;
 const setPet=(pet:Partial<CaptionPet>)=>{if(!saving)change({...draft,pet:{...draft.pet,...pet}})};
 const previewPet=(side:Side)=><CaptionPetLane side={side} pet={draft.pet} skin={skin} onChange={setPet} disabled={saving}/>;
 const fixed=(label:string,children:ReactNode)=><span className="desktop-preview-fixed" title={t(label)}>{children}</span>;
 const previewSide=(side:Side)=><div className="desktop-preview-side" data-side={side} data-drop={dropSlot?.side===side||undefined}>
  {draft[side].map((id,index)=><button key={id} type="button" data-preview-shortcut={id} data-dragged={dragged===id||undefined}
   data-drop={dropSlot?.before===id&&dragged!==id||undefined} draggable={!saving} onDragStart={event=>start(event,id)} onDragEnd={stop}
   onDragOver={event=>over(event,side,insertBefore(event,side,index))} onDrop={event=>drop(event,side,insertBefore(event,side,index))}
   aria-pressed={selected===id} title={name(id)} aria-label={name(id)} disabled={saving} onClick={()=>setSelected(id)}>{icon(id)}</button>)}
 </div>;
 const previewDrop=(side:Side)=>({
  onDragOver:(event:DragEvent)=>over(event,side),
  onDragLeave:(event:DragEvent)=>leave(event,side),
  onDrop:(event:DragEvent)=>drop(event,side),
 });
 const defaultSide:Side=draft.left.length<=draft.right.length?'left':'right';
 return <section className="desktop-shortcut-settings">
  <header className="desktop-layout-heading">
   <div><h3>{t('标题栏布局')}</h3><p>{t('把快捷项拖上标题栏，拖回下方即可移除。')}</p></div>
   <span className="desktop-shortcut-count">{added.length} / {captionLimit}</span>
  </header>
  <figure className="desktop-layout-preview">
   <figcaption><strong>{t('标题栏预览')}</strong><span><LockKeyhole size={12}/>{t('固定按钮')}</span></figcaption>
   <div className="desktop-preview-bar" role="group" aria-label={t('标题栏预览')} data-dragging={!!dragged||undefined}
    data-caption-pet-track="" style={{'--caption-left-space':draft.left.length,'--caption-right-space':draft.right.length} as CSSProperties}>
    <div className="desktop-preview-half" {...previewDrop('left')}>
     <div className="desktop-preview-nav" aria-hidden="true">{fixed('后退',<ArrowLeft/>)}{fixed('前进',<ArrowRight/>)}</div>
     {previewSide('left')}
     {previewPet('left')}
    </div>
    <div className="desktop-preview-title" title={title} {...previewDrop(defaultSide)}><AudioLines size={13}/><strong>{title}</strong></div>
    <div className="desktop-preview-half is-right" {...previewDrop('right')}>
     {previewPet('right')}
     {previewSide('right')}
     <div className="desktop-preview-tools" aria-hidden="true">
      {fixed('收件箱',<Inbox/>)}{fixed('使用指南',<CircleHelp/>)}{fixed('声栖模式',<span className="pet-mark"/>)}
     </div>
     <div className="desktop-preview-window" aria-hidden="true">
      {fixed('最小化',<Minus/>)}{fixed('最大化',<Square/>)}{fixed('关闭窗口',<X/>)}
     </div>
    </div>
   </div>
  </figure>
  <div className="desktop-layout-library" role="group" aria-label={t('可用快捷项')} data-drop={dropSlot?.side==='library'||undefined}
   onDragOver={event=>over(event,'library')} onDragLeave={event=>leave(event,'library')} onDrop={event=>drop(event,'library')}>
   <div className="desktop-layout-library-heading"><strong>{t('可用快捷项')}</strong>
    <span>{t(dragged&&added.includes(dragged)?'松开以移除':added.length>=captionLimit?'已达到快捷项上限':'点击也可添加')}</span></div>
   <div className="desktop-layout-library-items">{remaining.map(id=><button key={id} type="button"
    data-available-shortcut={id} draggable={!saving&&added.length<captionLimit} disabled={saving||added.length>=captionLimit}
    onDragStart={event=>start(event,id)} onDragEnd={stop}
    onClick={()=>place(id,defaultSide)}>{icon(id)}{name(id)}<Plus size={12}/></button>)}</div>
  </div>
  {selected&&selectedSide&&selectedIndex>=0&&<div className="desktop-layout-selection">
   <span>{icon(selected)}<strong>{name(selected)}</strong></span>
   <div className="desktop-layout-actions">
    <button type="button" aria-label={t('左移 {0}',name(selected))} title={t('左移 {0}',name(selected))}
     onClick={()=>move(selected,-1)} disabled={saving||selectedSide==='left'&&selectedIndex===0}><ArrowLeft size={14}/></button>
    <button type="button" aria-label={t('右移 {0}',name(selected))} title={t('右移 {0}',name(selected))}
     onClick={()=>move(selected,1)} disabled={saving||selectedSide==='right'&&selectedIndex===draft.right.length-1}><ArrowRight size={14}/></button>
    <button type="button" className="desktop-layout-remove" aria-label={t('移除 {0}',name(selected))} title={t('移除 {0}',name(selected))}
     disabled={saving} onClick={()=>remove(selected)}><Minus size={15}/></button>
   </div>
  </div>}
  <div className="desktop-widget-library">
   <header><strong>{t('标题栏插件')}</strong><div>
    <button type="button" disabled={saving||draft.widgets.length>=widgetLimit} onClick={()=>setCreating(value=>!value)} aria-expanded={creating}><Plus size={14}/>{t('创建插件')}</button>
    <button type="button" disabled={saving||draft.widgets.length>=widgetLimit} onClick={()=>widgetInput.current?.click()}><Upload size={14}/>{t('导入 JSON')}</button>
    <input ref={widgetInput} type="file" hidden accept=".json,application/json" aria-label={t('导入标题栏插件')} onChange={event=>{
     const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void importWidget(file);
    }}/>
   </div></header>
   {creating&&<div className="desktop-widget-editor">
    <label>{t('类型')}<select value={kind} onChange={event=>{setKind(event.target.value as WidgetDefinition['kind']);setWidgetValue('')}}>
     <option value="countdown">{t('倒计时')}</option><option value="text">{t('文字')}</option><option value="feed">{t('联网数据')}</option>
    </select></label>
    <label>{t('插件名称')}<input maxLength={32} value={widgetTitle} onChange={event=>setWidgetTitle(event.target.value)}/></label>
    {kind==='feed'?<>
     <label className="desktop-widget-url">{t('公开 HTTPS 地址')}<input type="url" maxLength={2048} value={widgetValue} onChange={event=>setWidgetValue(event.target.value)}/></label>
     <label>{t('JSON 字段')}<input maxLength={128} placeholder="current.temperature" value={field} onChange={event=>setField(event.target.value)}/></label>
     <label>{t('刷新间隔')}<select value={interval} onChange={event=>setInterval(Number(event.target.value))}>
      {[1,5,15,60].map(minutes=><option key={minutes} value={minutes*60}>{t('{0} 分钟',minutes)}</option>)}
     </select></label>
    </>:<label>{t(kind==='countdown'?'结束时间（本地）':'显示文字')}<input type={kind==='countdown'?'datetime-local':'text'} maxLength={60} value={widgetValue} onChange={event=>setWidgetValue(event.target.value)}/></label>}
    <button type="button" disabled={saving||!widgetTitle.trim()||!widgetValue.trim()} onClick={()=>{
     const widget=normalizeWidget({title:widgetTitle,kind,endAt:Date.parse(widgetValue),text:widgetValue,url:widgetValue.trim(),field,interval});
     if(addWidget(widget)){setCreating(false);setWidgetTitle('');setWidgetValue('');setField('')}
    }}>{t('创建')}</button>
   </div>}
   {draft.widgets.map(widget=><div className="desktop-widget-row" key={widget.id}>
    {icon(widget.id)}<strong title={widget.title}>{widget.title}</strong>
    {widget.kind==='feed'&&<small className="desktop-widget-source" title={new URL(widget.url).hostname}>{new URL(widget.url).hostname}</small>}
    <small>{t(added.includes(widget.id)?'已在标题栏':'可添加')}</small>
    <button type="button" disabled={saving} title={t('导出插件')} aria-label={t('导出插件')+' '+widget.title} onClick={()=>exportWidget(widget)}><Download size={14}/></button>
    <button type="button" disabled={saving} title={t('删除插件')} aria-label={t('删除插件')+' '+widget.title} onClick={()=>deleteWidget(widget.id)}><Trash2 size={14}/></button>
   </div>)}
  </div>
  <div className="desktop-layout-pet">
   <label><span className="desktop-layout-pet-icon"><SkinSprite skin={skin}/></span><span><strong>{t('标题栏桌宠')}</strong>
    <small>{t('沿用当前桌宠皮肤')}</small></span>
    <input aria-label={t('在标题栏显示桌宠')} type="checkbox" role="switch" checked={draft.pet.position!=='off'} disabled={saving}
     onChange={event=>setPet({position:event.target.checked?'left':'off'})}/>
   </label>
   {draft.pet.position!=='off'&&<div className="desktop-layout-pet-options">
    <div role="group" aria-label={t('桌宠位置')}>{sides.map(side=><button key={side} type="button" aria-pressed={draft.pet.position===side}
     disabled={saving} onClick={()=>setPet({position:side})}>{t(side==='left'?'左侧':'右侧')}</button>)}</div>
    <div role="group" aria-label={t('桌宠姿势')}>{([false,true] as const).map(sitting=><button key={String(sitting)} type="button" aria-pressed={draft.pet.sitting===sitting}
     disabled={saving} onClick={()=>setPet({sitting})}>{t(sitting?'坐下':'站立')}</button>)}</div>
   </div>}
  </div>
  {error&&<p className="desktop-layout-error" role="alert">{error}</p>}
  <footer>
   <button type="button" className="desktop-layout-reset" disabled={saving||sameLayout(draft,{...normalizeCaption(),widgets:draft.widgets})}
    onClick={()=>{change({...normalizeCaption(),widgets:draft.widgets});setSelected(null)}}><RotateCcw size={14}/>{t('恢复默认标题栏')}</button>
   <button type="button" className="button desktop-layout-save" disabled={saving||sameLayout(draft,layout)} onClick={()=>void submit()}>
    {saving?<LoadingRing/>:<Check size={16}/>} {t('保存布局')}
   </button>
  </footer>
 </section>;
}
