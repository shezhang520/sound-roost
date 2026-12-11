'use client';
import {useId,useRef,useState} from 'react';
import {ArrowLeft,Bold,Check,ClipboardList,Plus,Trash2} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {defaultNoticeStyle,maxNoticeRuns,noticeColors,noticeFonts,noticeSizes,readNoticeFormatting} from '../../lib/announcement-format.mjs';
import {AnnouncementText,type NoticeRun,type NoticeStyle} from './AnnouncementText';
import {LoadingRing} from './LoadingRing';

export type NoticeTaskDraft={id?:string,title:string,details:string};
type Props={
 initial?:{title:string,content:string,formatting?:unknown,tasks?:NoticeTaskDraft[]};
 rich:boolean;canManageTasks:boolean;busy:boolean;
 onCancel:()=>void;
 onSubmit:(draft:{title:string,content:string,formatting?:NoticeRun[],tasks?:NoticeTaskDraft[]})=>void;
};
const plain=defaultNoticeStyle as NoticeStyle;
const fontNames={system:'默认字体',sans:'无衬线',serif:'衬线',mono:'等宽'};
const colorNames={default:'默认颜色',amber:'琥珀',green:'浅绿',blue:'浅蓝',lavender:'浅紫',rose:'玫瑰'};

function stylesFor(text:string,runs:NoticeRun[]){
 const styles=Array<NoticeStyle>(text.length).fill(plain);
 for(const {from,to,style} of runs)styles.fill(style,from,to);
 return styles;
}
function compact(styles:NoticeStyle[]){
 const runs:NoticeRun[]=[];
 for(let from=0;from<styles.length;){
  const style=styles[from];
  let to=from+1;
  while(to<styles.length&&sameStyle(styles[to],style))to++;
  if(!sameStyle(style,plain))runs.push({from,to,style});
  from=to;
 }
 return runs;
}
function sameStyle(a:NoticeStyle,b:NoticeStyle){
 return a.bold===b.bold&&a.face===b.face&&a.color===b.color&&a.size===b.size;
}
function editText(before:string,after:string,caret:number,runs:NoticeRun[]){
 if(!runs.length||before===after)return runs;
 let from=0,tail=0;
 while(from<Math.min(before.length,after.length,caret)&&before[from]===after[from])from++;
 while(tail<Math.min(before.length-from,after.length-caret)&&before[before.length-1-tail]===after[after.length-1-tail])tail++;
 const styles=stylesFor(before,runs);
 const inherited=styles[from===0?0:from-1]||plain;
 return compact([...styles.slice(0,from),...Array<NoticeStyle>(after.length-from-tail).fill(inherited),...styles.slice(before.length-tail)]);
}

export function AnnouncementEditor({initial,rich,canManageTasks,busy,onCancel,onSubmit}:Props){
 const [title,setTitle]=useState(initial?.title||'');
 const [body,setBody]=useState(()=>({text:initial?.content||'',runs:readNoticeFormatting(initial?.formatting,initial?.content.length||0) as NoticeRun[]}));
 const [tasks,setTasks]=useState(()=>initial?.tasks?.map((task,index)=>({...task,key:index}))||[]);
 const [active,setActive]=useState(plain),[formatError,setFormatError]=useState('');
 const contentId=useId();
 const textarea=useRef<HTMLTextAreaElement>(null),selection=useRef({from:0,to:0}),sequence=useRef(tasks.length);
 const canPublish=(!!body.text.trim()||!!tasks.length)&&tasks.every(task=>!!task.title.trim());
 function updateSelection(node:HTMLTextAreaElement){
  const from=node.selectionStart,to=node.selectionEnd;
  selection.current={from,to};
  const run=body.runs.find(run=>run.from<=from&&run.to>from);
  setActive(run?.style||plain);
 }
 function applyStyle(patch:Partial<NoticeStyle>){
  let {from,to}=selection.current;
  if(from===to){from=0;to=body.text.length}
  const styles=stylesFor(body.text,body.runs);
  for(let at=from;at<to;at++)styles[at]={...styles[at],...patch};
  const runs=compact(styles);
  if(runs.length>maxNoticeRuns){setFormatError(t('公告文字格式过多或无效'));return}
  setFormatError('');setBody({...body,runs});setActive({...active,...patch});
  if(document.activeElement===textarea.current)textarea.current?.setSelectionRange(selection.current.from,selection.current.to);
 }
 function updateTask(key:number,patch:Partial<NoticeTaskDraft>){
  setTasks(values=>values.map(task=>task.key===key?{...task,...patch}:task));
 }
 return <form className="announcement-editor" onSubmit={event=>{
  event.preventDefault();
  if(!busy&&canPublish)onSubmit({title,content:body.text,...(rich?{formatting:body.runs}:{}),...(canManageTasks?{tasks:tasks.map(({id,title,details})=>({id,title,details}))}:{})});
 }}>
  <div className="announcement-editor-fields">
   <label>{t('公告标题')}<input aria-label={t('公告标题')} autoFocus maxLength={80} value={title} placeholder={t('例如：频道活动安排')} disabled={busy} onChange={event=>setTitle(event.target.value)}/></label>
   <label htmlFor={contentId}>{t('公告正文')}</label>
   {rich&&<div className="announcement-formatbar" role="group" aria-label={t('文字格式')}>
    <select value={active.face} aria-label={t('字体')} title={t('字体')} disabled={busy||!body.text} onChange={event=>applyStyle({face:event.target.value as NoticeStyle['face']})}>{noticeFonts.map(face=><option key={face} value={face}>{t(fontNames[face as keyof typeof fontNames])}</option>)}</select>
    <select value={active.size} aria-label={t('字号')} title={t('字号')} disabled={busy||!body.text} onChange={event=>applyStyle({size:Number(event.target.value)})}>{noticeSizes.map(size=><option key={size} value={size}>{size} px</option>)}</select>
    <button type="button" className="icon-btn" aria-label={t('粗体')} title={t('粗体')} aria-pressed={active.bold} disabled={busy||!body.text} onMouseDown={event=>event.preventDefault()} onClick={()=>applyStyle({bold:!active.bold})}><Bold size={16}/></button>
    <select value={active.color} aria-label={t('文字颜色')} title={t('文字颜色')} disabled={busy||!body.text} onChange={event=>applyStyle({color:event.target.value as NoticeStyle['color']})}>{noticeColors.map(color=><option key={color} value={color}>{t(colorNames[color as keyof typeof colorNames])}</option>)}</select>
   </div>}
   <textarea ref={textarea} id={contentId} aria-label={t('公告正文')} maxLength={6000} rows={6} value={body.text} placeholder={t('写下想告诉频道成员的事…')} disabled={busy}
    onSelect={event=>updateSelection(event.currentTarget)}
    onChange={event=>{
     const node=event.currentTarget;
     setBody({text:node.value,runs:editText(body.text,node.value,node.selectionEnd,body.runs)});
     selection.current={from:node.selectionStart,to:node.selectionEnd};
     setFormatError('');
    }}/>
   <div className="announcement-editor-note"><small>{rich?t('选择文字后调整格式，未选中文字时应用到全文'):t('成员确认后不再重复弹出')}</small><small>{body.text.length} / 6000</small></div>
   {formatError&&<p role="alert" className="announcement-format-error">{formatError}</p>}
   {!!body.runs.length&&<div className="announcement-format-preview"><small>{t('格式预览')}</small><AnnouncementText content={body.text} formatting={body.runs}/></div>}
   {(canManageTasks||!!tasks.length)&&<fieldset className="announcement-draft-tasks">
    <div className="announcement-draft-tasks-header"><div><h3><ClipboardList size={16}/>{t('频道待办')}</h3><small>{t('随公告发布，每位成员独立勾选')}</small></div>
     {canManageTasks&&<button type="button" className="button small" disabled={busy||tasks.length>=100} onClick={()=>{const key=sequence.current++;setTasks(values=>[...values,{key,title:'',details:''}])}}><Plus size={15}/>{t('添加待办')}</button>}
    </div>
    {tasks.map((task,index)=><div className="announcement-draft-task" key={task.key}>
     <span>{String(index+1).padStart(2,'0')}</span>
     <div><input aria-label={t('任务标题 {0}',index+1)} placeholder={t('任务标题')} required maxLength={100} value={task.title} disabled={busy||!canManageTasks} onChange={event=>updateTask(task.key,{title:event.target.value})}/>
     <textarea aria-label={t('任务说明 {0}',index+1)} placeholder={t('任务说明（选填）')} maxLength={1500} rows={2} value={task.details} disabled={busy||!canManageTasks} onChange={event=>updateTask(task.key,{details:event.target.value})}/></div>
     {canManageTasks&&<button type="button" className="icon-btn announcement-draft-remove" aria-label={t('移除第 {0} 项待办',index+1)} disabled={busy} onClick={()=>setTasks(values=>values.filter(value=>value.key!==task.key))}><Trash2 size={15}/></button>}
    </div>)}
   </fieldset>}
  </div>
  <footer><button type="button" className="button outline" disabled={busy} onClick={onCancel}><ArrowLeft size={15}/>{t('返回公告')}</button><button className="button" disabled={busy||!canPublish} aria-busy={busy}>{busy?<LoadingRing size={16}/>:<Check size={16}/>} {t(busy?'正在发布…':initial?'保存修改':'发布公告')}</button></footer>
 </form>;
}
