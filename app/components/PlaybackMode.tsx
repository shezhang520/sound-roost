'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ListOrdered,Repeat1,Shuffle,Repeat,Check} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
const modes=[{id:'seq',name:'顺序播放',Icon:ListOrdered},{id:'single',name:'单曲循环',Icon:Repeat1},{id:'random',name:'随机播放',Icon:Shuffle},{id:'loop',name:'列表循环',Icon:Repeat}];
export function PlaybackMode({value,disabled,onChange}:{value:string,disabled:boolean,onChange:(mode:string)=>void}){
 const [open,S]=useState(false),[position,P]=useState({left:0,top:0,above:true}),root=useRef<HTMLDivElement>(null),menu=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null),current=modes.find(v=>v.id===value)||modes[0];
 function show(){if(open){S(false);return}const r=button.current?.getBoundingClientRect();if(!r)return;const above=r.top>=210;P({left:Math.max(10,Math.min(innerWidth-206,r.left+r.width/2-98)),top:above?r.top-198:Math.min(innerHeight-194,r.bottom+12),above});S(true)}
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)&&!menu.current?.contains(e.target as Node))S(false)},close=()=>S(false),key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();S(false);button.current?.focus()}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);window.addEventListener('resize',close);window.addEventListener('scroll',close,true);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);window.removeEventListener('resize',close);window.removeEventListener('scroll',close,true)}},[open]);
 useEffect(()=>{if(disabled)S(false)},[disabled]);
 return <div className="playback-mode" ref={root}><button ref={button} disabled={disabled} aria-label={t('播放模式')+' · '+t(current.name)} title={t(current.name)} aria-haspopup="menu" aria-expanded={open} className={open?'active':''} onClick={show}><current.Icon size={19}/></button>{open&&createPortal(<div ref={menu} className="playback-mode-menu" data-placement={position.above?'above':'below'} style={{left:position.left,top:position.top}} role="menu" aria-label={t('播放模式')}>{modes.map(({id,name,Icon})=><button key={id} role="menuitemradio" aria-checked={id===value} onClick={()=>{S(false);onChange(id);button.current?.focus()}}><Icon size={18}/><span>{t(name)}</span>{id===value&&<Check size={15}/>}</button>)}</div>,document.body)}</div>;
}
