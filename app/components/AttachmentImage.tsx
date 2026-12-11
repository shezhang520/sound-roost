'use client';

import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent,type ReactNode,type RefObject} from 'react';
import {ArrowUpRight,Check,Circle,Crop,Crosshair,Download,Image as ImageIcon,PenLine,Pin,ScanText,Square,Type,Undo2,X,ZoomIn,ZoomOut} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {getLanguage,tr as t} from '../../lib/language.mjs';
import {attachmentPreviewURL,canvasBlob,type ViewerFile} from '../../lib/attachment-preview';
import {box,drawImageEdit,editedImage,emptyEdit,type Bounds,type Edit,type Mark,type MarkKind,type Point} from '../../lib/image-annotations';
import {attachmentDesktop,DownloadAttachment} from './AttachmentDownload';

const languages=[['eng','en','English'],['chi_sim','zh-CN','简体中文'],['jpn','ja','日本語']];
const colors=['#ff5e61','#ffd261','#bced95','#64baff','#ffffff','#292b32'];
const tools=[
 ['rect','矩形',Square],['ellipse','椭圆',Circle],['arrow','箭头',ArrowUpRight],['pen','画笔',PenLine],
 ['mosaic','马赛克',MosaicIcon],['text','文字',Type],['crop','裁剪',Crop],
] as const;
type Tool=MarkKind|'crop';
type Gesture={tool:Tool|'pan',start:Point,end:Point,color:string,width:number,points:Point[]};
type OCRWorker={recognize:(image:Blob)=>Promise<{data:{text:string}}>,terminate:()=>Promise<unknown>};
type OCR={createWorker:(language:string,mode:number,options:Record<string,string|boolean>)=>Promise<OCRWorker>};
export type ImageActions={copy:()=>Promise<void>,ocr:()=>void};
let enginePromise:Promise<OCR>|undefined;

function MosaicIcon({size=18}:{size?:number}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
  <rect x="3" y="3" width="5" height="5" rx="1"/><rect x="10" y="3" width="5" height="5" rx="1" opacity=".4"/><rect x="17" y="3" width="4" height="5" rx="1"/>
  <rect x="3" y="10" width="5" height="5" rx="1" opacity=".4"/><rect x="10" y="10" width="5" height="5" rx="1"/><rect x="17" y="10" width="4" height="5" rx="1" opacity=".4"/>
  <rect x="3" y="17" width="5" height="4" rx="1"/><rect x="10" y="17" width="5" height="4" rx="1" opacity=".4"/><rect x="17" y="17" width="4" height="4" rx="1"/>
 </svg>;
}

function ocrEngine(){
 if(!enginePromise)enginePromise=new Promise<OCR>((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='/attachment-ocr/tesseract.min.js';
  script.onload=()=>resolve((window as Window&{Tesseract?:OCR}).Tesseract!);
  script.onerror=()=>{script.remove();reject(Error(t('图片识字组件无法启动')))};
  document.head.appendChild(script);
 }).catch(error=>{enginePromise=undefined;throw error});
 return enginePromise;
}

export function MediaTool({label,icon,action,disabled=false,pressed,primary=false}:{label:string,icon:ReactNode,action:()=>void,disabled?:boolean,pressed?:boolean,primary?:boolean}){
 return <button type="button" className={'attachment-tool'+(primary?' primary':'')} title={t(label)} aria-label={t(label)}
  aria-pressed={pressed} onClick={action} disabled={disabled}>{icon}</button>;
}

function saveLink(url:string,name:string){
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
}

export function AttachmentImage({file,actions,native,pinned,onPin,onSaveEdit,onNotice}:{file:ViewerFile,actions:RefObject<ImageActions|null>,native:boolean,pinned:boolean,onPin:()=>void,onSaveEdit:(url:string)=>void,onNotice:(message:string)=>void}){
 const stage=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),source=useRef<HTMLImageElement>(null);
 const ocr=useRef<OCRWorker|null>(null),task=useRef(0),drag=useRef<Gesture|null>(null),frame=useRef(0);
 const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading'),[retry,setRetry]=useState(0),[fit,setFit]=useState(1);
 const [view,setView]=useState({scale:0,x:0,y:0}),[panning,setPanning]=useState(false);
 const [editing,setEditing]=useState(false),[tool,setTool]=useState<Tool>('pen'),[color,setColor]=useState(colors[0]),[width,setWidth]=useState(4);
 const [edits,setEdits]=useState<Edit[]>([emptyEdit]),[cropPreview,setCropPreview]=useState<Bounds|null>(null),[textPoint,setTextPoint]=useState<Point|null>(null),[caption,setCaption]=useState('');
 const [showOCR,setShowOCR]=useState(false),[language,setLanguage]=useState(languages.find(value=>value[1]===getLanguage())?.[0]||'eng');
 const [words,setWords]=useState(''),[ocrBusy,setOCRBusy]=useState(false),[ocrNote,setOCRNote]=useState('');
 const edit=edits.at(-1)||emptyEdit,scale=view.scale||fit,ready=status==='ready';

 useEffect(()=>{
  const serial=++task.current,controller=new AbortController();
  let path='';
  setStatus('loading');
  void (async()=>{
   const sources=[attachmentPreviewURL(file,'image'),attachmentPreviewURL(file,'thumb')].filter(Boolean);
   for(const src of sources){
    const response=await fetch(src,{signal:controller.signal,cache:'no-store'});
    const length=Number(response.headers.get('content-length'));
    if(!response.ok||!response.headers.get('content-type')?.startsWith('image/jpeg')||length<=0||length>250000){
     await response.body?.cancel();continue;
    }
    const blob=await response.blob();
    if(blob.size>250000)continue;
    path=URL.createObjectURL(blob);
    const image=new Image();image.src=path;await image.decode();
    if(serial!==task.current)return;
    source.current=image;setStatus('ready');return;
   }
   throw Error('preview unavailable');
  })().catch(()=>{if(!controller.signal.aborted)setStatus('error')});
  return()=>{
   task.current++;controller.abort();source.current=null;
   if(path)URL.revokeObjectURL(path);
   void ocr.current?.terminate().catch(()=>{});ocr.current=null;
   cancelAnimationFrame(frame.current);
  };
 },[file.url,retry]);

 useLayoutEffect(()=>{
  const current=stage.current,image=source.current;
  if(!ready||!current||!image)return;
  const update=()=>setFit(Math.max(.05,Math.min(1,(current.clientWidth-32)/image.naturalWidth,(current.clientHeight-28)/image.naturalHeight)));
  const observer=new ResizeObserver(update);observer.observe(current);update();
  return()=>observer.disconnect();
 },[ready,showOCR]);

 useLayoutEffect(()=>{
  if(ready&&canvas.current&&source.current)drawImageEdit(canvas.current,source.current,edit);
 },[ready,edit]);

 function changeZoom(multiplier:number,clientX?:number,clientY?:number){
  const area=stage.current?.getBoundingClientRect();
  if(!ready||!area)return;
  const x=clientX===undefined?0:clientX-area.left-area.width/2;
  const y=clientY===undefined?0:clientY-area.top-area.height/2;
  setView(previous=>{
   const from=previous.scale||fit;
   const next=Math.max(Math.min(.25,fit),Math.min(5,from*multiplier));
   const ratio=next/from;
   return{scale:next,x:x-(x-previous.x)*ratio,y:y-(y-previous.y)*ratio};
  });
 }

 useEffect(()=>{
  const target=stage.current;
  if(!target||!ready)return;
  const wheel=(event:WheelEvent)=>{event.preventDefault();changeZoom(event.deltaY<0?1.15:1/1.15,event.clientX,event.clientY)};
  target.addEventListener('wheel',wheel,{passive:false});
  return()=>target.removeEventListener('wheel',wheel);
 },[ready,fit]);

 function point(e:PointerEvent<HTMLCanvasElement>):Point{
  const bounds=e.currentTarget.getBoundingClientRect();
  return{x:Math.max(0,Math.min(e.currentTarget.width,(e.clientX-bounds.left)*e.currentTarget.width/bounds.width)),
   y:Math.max(0,Math.min(e.currentTarget.height,(e.clientY-bounds.top)*e.currentTarget.height/bounds.height))};
 }

 function begin(e:PointerEvent<HTMLCanvasElement>){
  const pan=!editing&&e.button===0||e.button===1;
  if(!pan&&e.button!==0)return;
  e.preventDefault();
  const start=pan?{x:e.clientX,y:e.clientY}:point(e);
  if(!pan&&tool==='text'){
   if(!textPoint){setTextPoint(start);setCaption('')}
   return;
  }
  if(textPoint&&!pan)return;
  drag.current={tool:pan?'pan':tool,start,end:start,color,width,points:[start]};
  setPanning(pan);
  e.currentTarget.setPointerCapture(e.pointerId);
 }

 function move(e:PointerEvent<HTMLCanvasElement>){
  const current=drag.current;if(!current)return;
  if(current.tool==='pan'){
   const end={x:e.clientX,y:e.clientY},x=end.x-current.end.x,y=end.y-current.end.y;
   current.end=end;setView(old=>({...old,x:old.x+x,y:old.y+y}));return;
  }
  current.end=point(e);
  if(current.tool==='pen'&&current.points.length<6000)current.points.push(current.end);
  if(current.tool==='crop'){setCropPreview(box(current.start,current.end));return;}
  if(frame.current)return;
  frame.current=requestAnimationFrame(()=>{
   frame.current=0;const current=drag.current;
   if(current&&current.tool!=='pan'&&current.tool!=='crop'&&canvas.current&&source.current){
    const {tool:kind,...mark}=current;
    drawImageEdit(canvas.current,source.current,edit,{kind,...mark});
   }
  });
 }

 function finish(e:PointerEvent<HTMLCanvasElement>,cancel=false){
  const current=drag.current;drag.current=null;
  setPanning(false);setCropPreview(null);
  if(!current||current.tool==='pan')return;
  if(!cancel){
   const end=point(e),{start,tool:kind,color,width,points}=current;
   const area=box(start,end);
   if(kind==='crop'&&area.w>=6&&area.h>=6){setEdits(previous=>[...previous,{...edit,crop:area}]);return;}
   if(kind!=='crop'&&edit.marks.length<180&&(kind==='pen'||area.w+area.h>=4)){
    const mark:Mark={kind,start,end,color,width,points:kind==='pen'?[...points,end]:undefined};
    setEdits(previous=>[...previous,{...edit,marks:[...edit.marks,mark]}]);return;
   }
  }
  if(canvas.current&&source.current)drawImageEdit(canvas.current,source.current,edit);
 }

 function finishText(){
  if(textPoint&&caption.trim()&&edit.marks.length<180){
   const mark:Mark={kind:'text',start:textPoint,end:textPoint,text:caption.trim(),color,width};
   setEdits(previous=>[...previous,{...edit,marks:[...edit.marks,mark]}]);
  }
  setTextPoint(null);
 }

 function clearEdit(){
  setEditing(false);setEdits([emptyEdit]);setTextPoint(null);setCropPreview(null);
  drag.current=null;
 }

 async function copy(){
  if(!source.current)return;
  const png=canvasBlob(editedImage(source.current,edit),'image/png');
  await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);
  onNotice('图片已复制到剪贴板。');
 }

 async function finishEdit(){
  try{await copy();clearEdit()}catch{onNotice('无法复制图片，请重试。')}
 }

 async function saveEdit(){
  if(!source.current)return;
  try{
   const url=URL.createObjectURL(await canvasBlob(editedImage(source.current,edit),'image/png'));
   if(native)onSaveEdit(url);
   else saveLink(url,file.name.replace(/\.[^.]+$/,'')+'-edit.png');
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch{onNotice('无法生成图片')}
 }

 useEffect(()=>{
  actions.current=ready?{copy,ocr:()=>setShowOCR(true)}:null;
  return()=>{actions.current=null};
 });

 async function recognize(){
  if(!source.current||ocrBusy)return;
  const serial=task.current;
  setOCRBusy(true);setOCRNote('');setWords('');
  let worker:OCRWorker|undefined;
  try{
   const image=await canvasBlob(editedImage(source.current,edit),'image/png');
   const engine=await ocrEngine();
   if(serial!==task.current)return;
   const base=location.origin+'/attachment-ocr/';
   worker=await engine.createWorker(language,1,{workerPath:base+'worker.min.js',corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,gzip:false,workerBlobURL:false,cacheMethod:'none'});
   if(serial!==task.current)return;
   ocr.current=worker;
   const result=await worker.recognize(image);
   if(serial===task.current){
    const text=result.data.text.trim();setWords(text);
    if(!text)setOCRNote('没能识别出文字，可以先裁剪到文字区域再试。');
   }
  }catch{if(serial===task.current)setOCRNote('图片识字暂不可用，请重试。')}
  finally{
   if(worker){if(ocr.current===worker)ocr.current=null;void worker.terminate().catch(()=>{});}
   if(serial===task.current)setOCRBusy(false);
  }
 }

 function pin(){
  if(native){onPin();return;}
  const data=canvas.current?.toDataURL('image/jpeg',.75);
  if(data&&data.length<400000&&attachmentDesktop('pin',{image:data}))return;
  onNotice('图片置顶可在 Windows 客户端使用。');
 }

 const crop=cropPreview||edit.crop,image=source.current;
 return <>
  <div className={'attachment-image-workspace'+(showOCR&&ready?' has-tools':'')}>
   <div ref={stage} className={'attachment-image-stage'+(editing?' editing':'')+(panning?' panning':'')}>
    {ready&&image?<div className="attachment-image-paper" style={{
     width:image.naturalWidth*scale,height:image.naturalHeight*scale,left:'calc(50% + '+view.x+'px)',top:'calc(50% + '+view.y+'px)',
    }}>
     <canvas ref={canvas} aria-label={file.name} onPointerDown={begin} onPointerMove={move} onPointerUp={finishPointer=>finish(finishPointer)} onPointerCancel={event=>finish(event,true)} />
     {crop&&editing&&<div className="attachment-crop-outline" style={{left:crop.x*scale,top:crop.y*scale,width:crop.w*scale,height:crop.h*scale}}/>}
    </div>:<div className="attachment-viewer-state" role="status">{status==='loading'?<>
      <LoadingRing size={24}/>{t('正在加载图片预览…')}
    </>:<><ImageIcon size={29}/>{t('没有可用的预览，可下载原文件。')}<button className="text-button" onClick={()=>setRetry(n=>n+1)}>{t('重新加载')}</button></>}</div>}
   </div>
   {showOCR&&ready&&<aside className="attachment-image-tools">
    <header><strong>{t('识别文字')}</strong><MediaTool label="收起" icon={<X size={16}/>} action={()=>setShowOCR(false)}/></header>
    <label>{t('图片文字语言')}<select value={language} onChange={e=>setLanguage(e.target.value)}>{languages.map(([id,,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <button className="button small outline" disabled={ocrBusy} onClick={()=>void recognize()}><ScanText size={16}/>{t('开始识别')}</button>
    <textarea aria-label={t('识别出的文字')} placeholder={t('识别出的文字')} value={words} onChange={e=>setWords(e.target.value)} maxLength={12000}/>
    {words&&<button className="text-button" onClick={()=>void navigator.clipboard.writeText(words).then(()=>onNotice('已复制')).catch(()=>onNotice('无法复制图片，请重试。'))}>{t('复制文字')}</button>}
    {ocrBusy&&<p className="attachment-progress" role="status"><LoadingRing size={16}/>{t('正在识别图片文字…')}</p>}
    {ocrNote&&<p role="status">{t(ocrNote)}</p>}
   </aside>}
  </div>
  {editing&&ready&&<div className="attachment-editor" role="group" aria-label={t('编辑预览图')}>
   {textPoint&&<form className="attachment-editor-text" onSubmit={event=>{event.preventDefault();finishText()}}>
    <input autoFocus value={caption} maxLength={150} aria-label={t('输入标注文字')} placeholder={t('输入标注文字')} onChange={event=>setCaption(event.target.value)}/>
    <button className="button small" type="submit">{t('添加文字')}</button>
    <MediaTool label="取消" icon={<X size={17}/>} action={()=>setTextPoint(null)}/>
   </form>}
   <div className="attachment-editor-options">
    <div className="attachment-ink-sizes" role="group" aria-label={t('画笔粗细')}>{[2,4,8].map((n,i)=>
     <button key={n} type="button" aria-label={t('画笔粗细 {0}',i+1)} aria-pressed={width===n} onClick={()=>setWidth(n)}><i style={{width:n+2,height:n+2}}/></button>)}</div>
    <div className="attachment-ink-palette" role="group" aria-label={t('颜色')}>{colors.map((c,i)=>
     <button key={c} type="button" aria-pressed={color===c} aria-label={t(['红色','黄色','绿色','蓝色','白色','黑色'][i])} onClick={()=>setColor(c)}><i style={{backgroundColor:c}}/></button>)}</div>
   </div>
   <div className="attachment-editor-tools">
    <div className="attachment-mark-tools">
     {tools.map(([kind,label,Icon])=><MediaTool key={kind} label={label} icon={<Icon size={20}/>} pressed={tool===kind}
      action={()=>{setTool(kind);setTextPoint(null)}}/>)}
    </div>
    <div className="attachment-editor-confirm">
     <MediaTool label="撤销" icon={<Undo2 size={21}/>} disabled={edits.length<2} action={()=>setEdits(old=>old.slice(0,-1))}/>
     <MediaTool label="保存编辑副本" icon={<Download size={20}/>} action={()=>void saveEdit()}/>
     <MediaTool label="取消编辑" icon={<X size={21}/>} action={clearEdit}/>
     <button type="button" className="attachment-editor-done" onClick={()=>void finishEdit()}><Check size={17}/>{t('完成并复制')}</button>
    </div>
   </div>
  </div>}
  <div className="attachment-viewer-footer attachment-image-footer">
   <div className="attachment-zoom">
    <MediaTool label="缩小" icon={<ZoomOut size={18}/>} action={()=>changeZoom(1/1.25)} disabled={!ready}/>
    <span>{Math.round(scale*100)}%</span>
    <MediaTool label="放大" icon={<ZoomIn size={18}/>} action={()=>changeZoom(1.25)} disabled={!ready}/>
    <MediaTool label={view.scale===1?'适应窗口':'实际大小'} icon={<Crosshair size={17}/>} action={()=>setView({scale:view.scale===1?0:1,x:0,y:0})} disabled={!ready}/>
   </div>
   {!editing&&<div className="attachment-viewer-actions">
    <MediaTool label="编辑预览图" icon={<PenLine size={19}/>} action={()=>{setEditing(true);setShowOCR(false)}} disabled={!ready}/>
    <MediaTool label="识别文字" icon={<ScanText size={19}/>} action={()=>setShowOCR(!showOCR)} pressed={showOCR} disabled={!ready}/>
    <MediaTool label={pinned?'取消置顶':'置顶图片'} icon={<Pin size={18}/>} action={pin} pressed={pinned} disabled={!ready}/>
    <DownloadAttachment file={file} className="button small"><Download size={16}/>{t('下载原文件')}</DownloadAttachment>
   </div>}
  </div>
 </>;
}
