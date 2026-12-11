'use client';

import {useEffect,useRef,useState,type PointerEvent,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Crop,X} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import './avatar-editor.css';

type CropBox={x:number;y:number;size:number};
type Picture={bitmap:ImageBitmap;url:string};
type Drag={origin:{x:number;y:number};box:CropBox;move:boolean};
type Props={onSaved:(user:any)=>void;onError:(message:string)=>void;hasAvatar:boolean;compact?:boolean;trigger?:ReactNode};
const clamp=(value:number,low:number,high:number)=>Math.min(high,Math.max(low,value));

export function AvatarEditor({onSaved,onError,hasAvatar,compact=false,trigger}:Props){
 const fileInput=useRef<HTMLInputElement>(null),dialog=useRef<HTMLDialogElement>(null),drag=useRef<Drag|null>(null);
 const [picture,setPicture]=useState<Picture|null>(null),[box,setBox]=useState<CropBox>({x:0,y:0,size:1}),[busy,setBusy]=useState(false);
 const opened=useRef(true);
 const width=picture?.bitmap.width||1,height=picture?.bitmap.height||1,maximum=Math.min(width,height);
 const minimum=Math.max(1,Math.round(maximum*.12));
 useEffect(()=>{opened.current=true;return()=>{opened.current=false}},[]);
 useEffect(()=>{
  if(!picture)return;
  dialog.current?.showModal();
  return()=>{URL.revokeObjectURL(picture.url);picture.bitmap.close()};
 },[picture]);
 async function choose(file?:File){
  if(!file)return;
  setBusy(true);
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)
    throw Error(t('请选择 10MB 以内的 JPG、PNG 或 WebP 图片'));
   const bitmap=await createImageBitmap(file);
   if(!opened.current){bitmap.close();return;}
   const size=Math.max(1,Math.round(Math.min(bitmap.width,bitmap.height)*.8));
   setBox({x:(bitmap.width-size)/2,y:(bitmap.height-size)/2,size});
   setPicture({bitmap,url:URL.createObjectURL(file)});
  }catch(error){onError((error as Error).message)}
  finally{setBusy(false);if(fileInput.current)fileInput.current.value=''}
 }
 function position(event:PointerEvent<HTMLElement>){
  const rect=event.currentTarget.getBoundingClientRect();
  return {x:clamp((event.clientX-rect.left)*width/rect.width,0,width),
   y:clamp((event.clientY-rect.top)*height/rect.height,0,height)};
 }
 function moveBox(base:CropBox,dx:number,dy:number){
  setBox({...base,x:clamp(base.x+dx,0,width-base.size),y:clamp(base.y+dy,0,height-base.size)});
 }
 function begin(event:PointerEvent<HTMLElement>){
  if(busy||event.button!==0)return;
  const origin=position(event);
  drag.current={origin,box,move:origin.x>=box.x&&origin.x<=box.x+box.size&&origin.y>=box.y&&origin.y<=box.y+box.size};
  event.currentTarget.setPointerCapture(event.pointerId);
 }
 function track(event:PointerEvent<HTMLElement>){
  const active=drag.current;
  if(!active)return;
  const current=position(event),dx=current.x-active.origin.x,dy=current.y-active.origin.y;
  if(active.move){moveBox(active.box,dx,dy);return}
  const side=Math.min(Math.max(Math.abs(dx),Math.abs(dy)),dx<0?active.origin.x:width-active.origin.x,dy<0?active.origin.y:height-active.origin.y);
  if(side<minimum)return;
  setBox({x:active.origin.x+(dx<0?-side:0),y:active.origin.y+(dy<0?-side:0),size:side});
 }
 async function save(avatar:string){
  setBusy(true);
  try{
   const response=await fetch('/api/auth/avatar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({avatar})});
   const result=await response.json() as {user?:unknown;error?:string};
   if(!response.ok)throw Error(result.error);
   setPicture(null);onSaved(result.user);
  }catch(error){onError((error as Error).message)}
  finally{setBusy(false)}
 }
 async function submit(){
  if(!picture||busy)return;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
  canvas.getContext('2d')!.drawImage(picture.bitmap,box.x,box.y,box.size,box.size,0,0,192,192);
  let avatar=canvas.toDataURL('image/webp',.8);
  if(avatar.length>40000)avatar=canvas.toDataURL('image/jpeg',.65);
  if(avatar.length>40000){onError(t('这张图片压缩后仍过大，请换一张图片'));return}
  await save(avatar);
 }
 return <div className={compact?'avatar-editor compact':'avatar-editor'}>
  <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={t('选择头像图片')} hidden ref={fileInput} onChange={event=>void choose(event.target.files?.[0])}/>
  <button type="button" aria-label={compact?t('更换我的头像'):undefined} className={compact?'profile-avatar-button':'button full outline'} disabled={busy} onClick={()=>fileInput.current?.click()}>{trigger||t(busy?'正在处理头像…':'更换头像')}</button>
  {hasAvatar&&!compact&&<button className="text-button" disabled={busy} onClick={()=>void save('')}>{t('恢复文字头像')}</button>}
  {picture&&createPortal(<dialog ref={dialog} className="avatar-crop-dialog" aria-label={t('裁剪头像')}
   onCancel={event=>{event.preventDefault();if(!busy)setPicture(null)}} onKeyDown={event=>event.stopPropagation()}>
   <header><h2><Crop size={20}/>{t('裁剪头像')}</h2><button type="button" className="icon-btn" aria-label={t('取消')} disabled={busy} onClick={()=>setPicture(null)}><X size={19}/></button></header>
   <p>{t('拖动方框来移动选区，也可以在方框外重新框选。')}</p>
   <div className="avatar-crop-stage" tabIndex={0} role="group" aria-label={t('头像选区')}
    style={{aspectRatio:width/height,width:`min(100%, ${52*width/height}vh)`}}
    onPointerDown={begin} onPointerMove={track} onPointerUp={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}
    onKeyDown={event=>{
     const direction=[['ArrowLeft',-1,0],['ArrowRight',1,0],['ArrowUp',0,-1],['ArrowDown',0,1]] as const;
     const arrow=direction.find(([key])=>key===event.key);
     if(!arrow||busy)return;
     event.preventDefault();
     const step=Math.max(1,maximum*(event.shiftKey ? .05 : .01));
     moveBox(box,arrow[1]*step,arrow[2]*step);
    }}>
    <img src={picture.url} alt="" draggable={false}/>
    <span className="avatar-crop-selection" data-avatar-crop-selection
     style={{left:box.x/width*100+'%',top:box.y/height*100+'%',width:box.size/width*100+'%',height:box.size/height*100+'%'}}/>
   </div>
   <label className="avatar-crop-size">{t('选区大小')}<input type="range" min={minimum} max={maximum} value={Math.round(box.size)} disabled={busy}
    onChange={event=>{const size=Number(event.target.value);setBox({size,x:clamp(box.x+(box.size-size)/2,0,width-size),y:clamp(box.y+(box.size-size)/2,0,height-size)})}}/></label>
   <footer><button type="button" className="button outline small" disabled={busy} onClick={()=>setPicture(null)}>{t('取消')}</button>
    <button type="button" className="button small" disabled={busy} onClick={()=>void submit()}>{t('保存头像')}</button></footer>
  </dialog>,document.body)}
 </div>;
}
