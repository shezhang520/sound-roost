'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,AudioLines,Heart,Music2,RotateCcw,Upload,X} from 'lucide-react';
import {tr as t} from '../../lib/language.mjs';
import {echoChart} from '../../lib/echo-beats.mjs';
import {echoTunnelBackground} from './echo-tunnel-background';

const tracks={
 up:{key:'W',label:'上',icon:ArrowUp,x:.5,y:.19,color:'#c5ff99'},
 left:{key:'A',label:'左',icon:ArrowLeft,x:.12,y:.52,color:'#9df7eb'},
 down:{key:'S',label:'下',icon:ArrowDown,x:.5,y:.85,color:'#ffcf93'},
 right:{key:'D',label:'右',icon:ArrowRight,x:.88,y:.52,color:'#d2bdff'}
};
type Lane=keyof typeof tracks;
type Beat={at:number;lane:Lane};
type Note=Beat&{resolved:boolean};
type Judgement='Perfect'|'Good'|'Miss';
type Cue={id:number;result:Judgement;healed:number};
const difficulties=[['easy','简单','只跟主要鼓点'],['normal','普通','保持原来的节奏'],['hard','困难','更多双键同拍']] as const;
type Difficulty=typeof difficulties[number][0];
const lanes=Object.keys(tracks) as Lane[];
const goodWindow=.175,perfectWindow=.07,travel=1.45,centerY=.52;
const directions={KeyW:'up',KeyA:'left',KeyS:'down',KeyD:'right'} as const;
function songTime(seconds:number){
 const whole=Math.floor(seconds);
 return `${Math.floor(whole/60)}:${String(whole%60).padStart(2,'0')}`;
}

export function EchoTunnel({onClose}:{onClose:()=>void}){
 const [phase,P]=useState<'pick'|'loading'|'ready'|'countdown'|'playing'|'win'|'lost'>('pick');
 const [title,T]=useState(''),[message,M]=useState(''),[life,L]=useState(100),[score,S]=useState(0),[total,N]=useState(0);
 const [cues,setCues]=useState<Partial<Record<Lane,Cue>>>({});
 const [countdown,setCountdown]=useState(5),[difficulty,setDifficulty]=useState<Difficulty|null>(null);
 const [duration,setDuration]=useState(0),[elapsed,setElapsed]=useState(0);
 const dialog=useRef<HTMLDialogElement>(null),canvas=useRef<HTMLCanvasElement>(null),audio=useRef<HTMLAudioElement>(null);
 const input=useRef<HTMLInputElement>(null),url=useRef(''),active=useRef(true),epoch=useRef(0);
 const chart=useRef<Beat[]>([]),round=useRef({playing:false,life:100,score:0,perfect:0,next:0,notes:[] as Note[]});
 const background=useRef<ReturnType<typeof echoTunnelBackground>|null>(null);
 const bursts=useRef<{lane:Lane;at:number}[]>([]),cueId=useRef(0);
 useEffect(()=>{
  const node=dialog.current,player=audio.current;
  if(node&&!node.open)node.showModal();
  active.current=true;
  return()=>{
   active.current=false;epoch.current++;round.current.playing=false;
   player?.pause();if(url.current)URL.revokeObjectURL(url.current);
   node?.close();
  };
 },[]);
 useEffect(()=>{if(phase==='playing')dialog.current?.focus({preventScroll:true})},[phase]);
 useEffect(()=>{
  if(phase!=='countdown')return;
  const started=performance.now();
  const timer=window.setInterval(()=>{
   const remaining=Math.ceil((5000-(performance.now()-started))/1000);
   if(remaining>0){setCountdown(remaining);return}
   clearInterval(timer);void playRound();
  },50);
  return()=>clearInterval(timer);
 },[phase]);
 function judge(lane:Lane,result:Judgement){
  const game=round.current,previousLife=game.life;
  if(result==='Miss')game.life=Math.max(0,game.life-5);
  else{
   if(result==='Perfect'&&++game.perfect%2===0)game.life=Math.min(100,game.life+10);
   game.score++;S(game.score);bursts.current.push({lane,at:performance.now()});
  }
  if(game.life!==previousLife)L(game.life);
  const cue={id:++cueId.current,result,healed:Math.max(0,game.life-previousLife)};
  setCues(previous=>({...previous,[lane]:cue}));
 }
 function expire(time:number){
  const game=round.current;
  while(game.life&&game.next<game.notes.length&&time>game.notes[game.next].at+goodWindow){
   const note=game.notes[game.next++];
   if(!note.resolved)judge(note.lane,'Miss');
  }
 }
 useEffect(()=>{
  const surface=canvas.current,ctx=surface?.getContext('2d');
  if(!surface||!ctx)return;
  const tunnel=echoTunnelBackground();background.current=tunnel;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame=0;
  function draw(stamp:number){
   const node=surface!,g=ctx!;
   const w=node.clientWidth,h=node.clientHeight,scale=Math.min(1.6,window.devicePixelRatio||1);
   if(node.width!==Math.round(w*scale)||node.height!==Math.round(h*scale)){node.width=Math.round(w*scale);node.height=Math.round(h*scale)}
   g.setTransform(scale,0,0,scale,0,0);
   const cx=w*.5,cy=h*centerY;
   tunnel.draw(g,w,h,stamp,reduced);
   const current=round.current,player=audio.current,time=player?.currentTime||0;
   if(current.playing&&player){
    expire(time);
    if(!current.life||player.ended){
     current.playing=false;player.pause();setElapsed(player.ended?player.duration:time);
     P(current.life&&current.score?'win':'lost');
    }else{
     for(const lane of lanes){
      const {x,y,color}=tracks[lane];
      g.strokeStyle=color+'44';g.lineWidth=1;g.beginPath();g.moveTo(cx,cy);g.lineTo(w*x,h*y);g.stroke();
     }
     let last=current.next;
     while(last<current.notes.length&&current.notes[last].at<=time+travel)last++;
     for(let i=last-1;i>=current.next;i--){
      const note=current.notes[i];if(note.resolved)continue;
      const {x,y,color}=tracks[note.lane];
      const distance=Math.min(1,Math.max(0,1+(time-note.at)/travel));
      const depth=distance**2;
      const size=Math.min(48,w*.065,h*.1)*(.15+.85*Math.min(1,depth));
      const px=cx+(w*x-cx)*depth,py=cy+(h*y-cy)*depth;
      const hot=Math.abs(note.at-time)<=goodWindow;
      g.globalAlpha=Math.min(1,.25+depth*1.8);g.fillStyle=color;
      g.shadowColor=color;g.shadowBlur=hot?22:10;
      g.beginPath();g.roundRect(px-size/2,py-size/2,size,size,Math.min(7,size*.18));g.fill();
      g.shadowBlur=0;g.strokeStyle='#ffffffbb';g.lineWidth=1;g.stroke();g.globalAlpha=1;
     }
     bursts.current=bursts.current.filter(burst=>stamp-burst.at<460);
     for(const burst of bursts.current){
      const {x,y,color}=tracks[burst.lane];
      const age=Math.max(0,(stamp-burst.at)/460),spread=reduced?22:16+age*66;
      g.fillStyle=color;g.strokeStyle=color;g.globalAlpha=(1-age)**2;
      g.beginPath();g.arc(w*x,h*y,spread*.66,0,Math.PI*2);g.stroke();
      for(let i=0;i<12;i++){
       const angle=i*Math.PI/6,reach=spread*(i%2?.65:1),size=5-age*3;
       g.fillRect(w*x+Math.cos(angle)*reach,h*y+Math.sin(angle)*reach,size,size);
      }
      g.globalAlpha=1;
     }
    }
   }
   frame=requestAnimationFrame(draw);
  }
  frame=requestAnimationFrame(draw);
  return()=>{cancelAnimationFrame(frame);background.current=null};
 },[]);
 async function load(file:File){
  const player=audio.current;
  if(!player||!difficulty)return;
  if(!/\.mp3$/i.test(file.name)){M(t('请选择 MP3 文件'));return}
  if(file.size>40*1024*1024){M(t('请选择小于 40 MB 的音频'));return}
  const id=++epoch.current;
  player.pause();round.current.playing=false;
  if(url.current)URL.revokeObjectURL(url.current);
  url.current=URL.createObjectURL(file);T(file.name);P('loading');M('');setDuration(0);setElapsed(0);
  try{
   await new Promise<void>((resolve,reject)=>{
    const timeout=setTimeout(()=>finish(false),6000);
    function finish(ok:boolean){clearTimeout(timeout);player!.removeEventListener('loadedmetadata',ready);player!.removeEventListener('error',failed);ok?resolve():reject(Error(t('无法读取音频文件')))}
    const ready=()=>finish(true),failed=()=>finish(false);
    player.addEventListener('loadedmetadata',ready);player.addEventListener('error',failed);
    player.src=url.current;player.load();
   });
   if(!active.current||epoch.current!==id)return;
   if(!Number.isFinite(player.duration)||player.duration<2||player.duration>600)throw Error(t('请选择 2 秒到 10 分钟的音频'));
   const decoder=new OfflineAudioContext(1,1,16000);
   const samples=await decoder.decodeAudioData(await file.arrayBuffer());
   if(!active.current||epoch.current!==id)return;
   const channels=Array.from({length:samples.numberOfChannels},(_,index)=>samples.getChannelData(index));
   chart.current=echoChart(channels,samples.sampleRate,samples.duration,difficulty) as Beat[];
   setDuration(player.duration);N(chart.current.length);start();
  }catch(e){
   if(!active.current||epoch.current!==id)return;
   URL.revokeObjectURL(url.current);url.current='';player.removeAttribute('src');
   M((e as Error).message||t('无法读取音频文件'));P('pick');
  }
 }
 function chooseAnother(){
  const player=audio.current;
  player?.removeAttribute('src');player?.load();
  if(url.current)URL.revokeObjectURL(url.current);
  url.current='';T('');M('');setDuration(0);setElapsed(0);P('pick');
 }
 function start(){
  L(100);S(0);M('');setCues({});bursts.current=[];setElapsed(0);setCountdown(5);P('countdown');
 }
 async function playRound(){
  const player=audio.current;
  if(!player)return;
  player.currentTime=0;M('');
  round.current={playing:true,life:100,score:0,perfect:0,next:0,notes:chart.current.map(beat=>({...beat,resolved:false}))};
  P('playing');
  try{await player.play()}catch{if(active.current){round.current.playing=false;P('ready');M(t('无法播放音频，请重试'))}}
 }
 function hit(lane:Lane){
  const game=round.current,player=audio.current;
  if(!game.playing||!game.life||!player||player.paused)return;
  background.current?.pulse(lane);
  const time=player.currentTime;
  let chosen:Note|undefined,distance=Infinity;
  for(let i=game.next;i<game.notes.length;i++){
   const note=game.notes[i],offset=Math.abs(note.at-time);
   if(note.at>time+goodWindow)break;
   if(note.lane!==lane||note.resolved||offset>goodWindow||offset>=distance)continue;
   chosen=note;distance=offset;
  }
  if(!chosen)return;
  chosen.resolved=true;judge(lane,distance<=perfectWindow?'Perfect':'Good');
 }
 const songClock=`${songTime(Math.min(elapsed,duration))} / ${songTime(duration)}`;
 return <dialog ref={dialog} className="echo-tunnel" tabIndex={-1} aria-label={t('回声隧道')} onCancel={event=>{event.preventDefault();onClose()}}
  onKeyDown={event=>{const lane=directions[event.code as keyof typeof directions];if(lane&&round.current.playing&&!event.altKey&&!event.ctrlKey&&!event.metaKey){event.preventDefault();if(!event.repeat)hit(lane)}}}
  onPointerMove={event=>{const r=event.currentTarget.getBoundingClientRect();background.current?.move((event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height)}} onPointerLeave={()=>background.current?.leave()}>
  <canvas ref={canvas} aria-hidden="true"/>
  <audio ref={audio} preload="auto" onTimeUpdate={event=>{if(round.current.playing)setElapsed(event.currentTarget.currentTime)}}/>
  <input ref={input} hidden type="file" accept="audio/mpeg,.mp3" aria-label={t('选择本地 MP3')} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void load(file)}}/>
  <header className="echo-hud">
   <span className="echo-hud-brand"><AudioLines size={20}/><strong>{t('回声隧道')}</strong></span>
   {duration>0&&<div className="echo-song">
    <div><small title={title}>{title}</small><time>{songClock}</time></div>
    <progress aria-label={t('歌曲播放进度')} aria-valuetext={songClock} value={Math.min(elapsed,duration)} max={duration}/>
   </div>}
   <div className="echo-hud-actions">
    {phase==='playing'&&<span><Heart size={16}/>{life} / 100 <b>{score} / {total}</b></span>}
    <button type="button" className="button outline small" onClick={onClose}><X size={15}/> Esc</button>
   </div>
  </header>
  {(phase==='playing'||phase==='countdown')&&<>
   <div className="echo-lanes" aria-label={t('节拍游戏区域')}>
    {lanes.map(lane=>{const {x,y,color,key,label,icon:Arrow}=tracks[lane],cue=cues[lane];return <button key={lane} type="button" className="echo-pad" style={{left:`${x*100}%`,top:`${y*100}%`,color}} aria-label={key} aria-keyshortcuts={key} aria-disabled={phase==='countdown'} onPointerDown={event=>{if(event.button===0){event.preventDefault();hit(lane)}}} onClick={event=>{if(event.detail===0)hit(lane)}}>
     <Arrow size={18} aria-hidden="true"/><kbd>{key}</kbd>{phase==='countdown'&&<small>{t(label)}</small>}
     {cue&&<span className="echo-judgement" key={cue.id} data-result={cue.result}>{cue.result}{cue.healed>0&&<small> +{cue.healed} ♥</small>}</span>}
    </button>})}
   </div>
   {phase==='countdown'&&<div className="echo-countdown" role="status"><span>{t('准备开始')}</span><strong>{countdown}</strong></div>}
   <footer className="echo-instructions">{t('光块到框时，按 W / A / S / D 或点击对应方向')}</footer>
  </>}
  {phase!=='playing'&&phase!=='countdown'&&<section className="echo-card">
   <Music2 size={26}/><h2>{t(phase==='win'?'抵达隧道尽头':phase==='lost'?'回声消散了':'回声隧道')}</h2>
   {phase==='win'?<p className="echo-mission">{t('做声栖，是想让相隔很远的人，也能像坐在同一个客厅一样，自由聊天、分享画面、一起看片。谢谢你来到这里。')}</p>:phase==='lost'?<p>{t(life?'没有命中节拍。再试一次吧。':'生命值用完了。再跟一次节拍吧。')}</p>:<p>{t('选好难度再导入 MP3。识别后倒数 5 秒，按 W / A / S / D 或点击对应方向。漏按扣 5 点，累计两次 Perfect 回 10 点。')}</p>}
   {phase==='pick'&&<fieldset className="echo-difficulties">
    <legend>{t('选择难度')}</legend>
    {difficulties.map(([value,label,detail])=><label key={value} className={difficulty===value?'chosen':''}>
     <input type="radio" name="echo-difficulty" checked={difficulty===value} onChange={()=>setDifficulty(value)} aria-label={t(label)}/>
     <strong>{t(label)}</strong><small>{t(detail)}</small>
    </label>)}
   </fieldset>}
   {title&&<small className="echo-track">{title}</small>}
   {message&&<p role="alert">{message}</p>}
   {(phase==='win'||phase==='lost')&&<p>{t('击中 {0} / {1} · 剩余生命 {2}',score,total,life)}</p>}
   {phase==='loading'?<p role="status">{t('正在识别节拍…')}</p>:<div>
    {(phase==='ready'||phase==='lost')&&<button type="button" className="button" onClick={()=>phase==='lost'?start():void playRound()}><RotateCcw size={17}/>{t(phase==='lost'?'再试一次':'开始游戏')}</button>}
    {phase==='win'&&<button type="button" className="button" onClick={onClose}>{t('返回主页面')}</button>}
    <button type="button" className="button outline" disabled={phase==='pick'&&!difficulty} onClick={()=>phase==='pick'?input.current?.click():chooseAnother()}><Upload size={17}/>{t(phase==='pick'?'选择本地 MP3':'换一首歌')}</button>
   </div>}
  </section>}
 </dialog>;
}
