'use client';

import {useEffect,useLayoutEffect,useRef,useState,type ChangeEvent,type CSSProperties,type DragEvent as ReactDragEvent,type KeyboardEvent as ReactKeyEvent,type ReactNode,type RefObject} from 'react';
import {ArrowLeft,AudioLines,BookOpen,Check,ChevronRight,Download,Hand,Headphones,ImagePlus,Link2,ListMusic,LockKeyhole,LockKeyholeOpen,Maximize,Mic,Minimize,Music2,Pause,Pin,PinOff,Play,Plus,SkipBack,SkipForward,Trash2,Volume2,VolumeX,X} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {tr as t} from '../../lib/language.mjs';
import {companionSkinFormat,weatherAnimationKinds,weatherFrameSize,weatherAnimationLimit,weatherAnimationFile,missingWeatherAnimation,invalidWeatherAnimation,requiredSkinFiles} from '../../lib/companion-weather.mjs';
import {desktopCommand,onDesktopMessage,setCompanionPreference,type CompanionPreferences} from './DesktopTitleBar';
import {useClock,type WeatherEffects,type WeatherKind} from './DesktopWeather';
import {MicrophoneIcon,useSpeakingPeers} from './VoiceActivity';
import {SkinSprite,skinWeatherImage,usePetIdle,type Skin} from './DesktopSkinSprite';

type SkinLibrary={skin:Skin|null,skins:Skin[]};
type SkinRPC=(options?:{action:'import'|'select'|'remove',id?:string,skin?:{name:string,image:string,preview:string,idleExtra:string,weatherAnimations:Record<string,string>}})=>Promise<SkinLibrary>;
export type CompanionMusic={
 title:string,detail:string,cover?:string,playing:boolean,paused?:boolean,canControl?:boolean,canPrevious?:boolean,
 queue?:{title?:string,artist?:string}[],queueSize?:number,loadQueue?:(open:boolean)=>void,
 control?:(action:'prev'|'next'|'pause'|'resume')=>void,stop?:()=>void,
 stream?:MediaStream,volume:number,onVolume:(value:number)=>void,
};
const skinV1='tongpin-desktop-pet-v1',skinV2='tongpin-desktop-pet-v2',skinV3='tongpin-desktop-pet-v3';
const baseSheetError='皮肤需要是 1024 × 1024 的 PNG 精灵表，每帧 256 × 256';
const idleSheetError='待机动画需要 512 × 512 的 idle-extra.png，文件不超过 384 KiB';
const folderDropError='请一次拖入一个解压后的桌宠文件夹';
async function droppedSkinFiles(folder:FileSystemDirectoryEntry){
 const reader=folder.createReader(),files:File[]=[];
 for(;;){
  const batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));
  if(!batch.length)return files;
  for(const entry of batch){
   if(!entry.isFile||!(/\.png$/i.test(entry.name)||entry.name.toLowerCase()==='skin.json'))continue;
   if(files.length>=32)throw Error(t('桌宠文件夹中的图片过多'));
   files.push(await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject)));
  }
 }
}
function skinDataURL(file:File){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(Error(t('无法读取这张 PNG 图片')));
  reader.readAsDataURL(new Blob([file],{type:'image/png'}));
 });
}
async function readSkinSheet(file:File,cell:number,rows:number,limit:number,error:string){
 const width=4*cell,height=rows*cell;
 if(file.size>limit)throw Error(error);
 const header=new Uint8Array(await file.slice(0,24).arrayBuffer());
 if(header.length<24||[137,80,78,71,13,10,26,10].some((byte,index)=>header[index]!==byte))throw Error(error);
 const view=new DataView(header.buffer);
 if(view.getUint32(16)!==width||view.getUint32(20)!==height)throw Error(error);
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error(t('无法读取这张 PNG 图片'))});
 try{
  if(bitmap.width!==width||bitmap.height!==height)throw Error(error);
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if(!context)throw Error(t('无法读取这张 PNG 图片'));
  context.drawImage(bitmap,0,0);
  const {data}=context.getImageData(0,0,width,height);
  const content=new Uint8Array(4*rows),transparent=new Uint8Array(4*rows);
  for(let y=0;y<height;y++){
   const row=Math.floor(y/cell)*4;
   for(let x=0;x<width;x++){
    const alpha=data[(y*width+x)*4+3],index=row+Math.floor(x/cell);
    if(alpha>=64)content[index]=1;
    if(alpha===0)transparent[index]=1;
   }
  }
  if(content.some((value,index)=>!value||!transparent[index]))throw Error(t('动画文件 {0} 的每一格都需要有角色和透明背景',file.name));
  if(cell===256){
   const preview=document.createElement('canvas');
   preview.width=preview.height=72;
   const context=preview.getContext('2d');
   if(context){context.imageSmoothingEnabled=false;context.drawImage(bitmap,0,0,256,256,0,0,72,72)}
   return preview.toDataURL('image/png');
  }
 }finally{bitmap.close()}
 return '';
}
async function exportCompanionSkin(skin:Skin){
 const {zipSync,strToU8}=await import('fflate');
 const assets:Record<string,Uint8Array>=Object.create(null);
 const safeName=skin.name.replace(/[<>:"/\\|?*]/g,'_').replace(/^[. ]+|[. ]+$/g,'')||'Skin';
 const folder='声栖桌宠-'+safeName;
 const format=skin.weatherAnimations?companionSkinFormat:skin.weather?skinV3:skin.idleExtra?skinV2:skinV1;
 assets[folder+'/skin.json']=strToU8(JSON.stringify({format,name:skin.name},null,2)+'\n');
 async function copy(url:string,name:string){
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw Error(t('无法读取桌宠皮肤'));
  assets[folder+'/'+name]=new Uint8Array(await response.arrayBuffer());
 }
 await Promise.all([copy(skin.image,'sprite.png'),skin.idleExtra&&copy(skin.idleExtra,'idle-extra.png'),skin.weather&&copy(skin.weather,'weather.png')]);
 if(skin.weatherAnimations)await Promise.all(weatherAnimationKinds.map(kind=>copy(skinWeatherImage(skin,kind)!,weatherAnimationFile(kind))));
 const bytes=zipSync(assets,{level:0}),blob=new Blob([new Uint8Array(bytes)],{type:'application/zip'});
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download=folder+'.zip';
 document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function useCompanionSkin(enabled:boolean){
 const [library,setLibrary]=useState<SkinLibrary>({skin:null,skins:[]});
 const rpc=()=>(window.tongpin as any)?.desktopSkin as SkinRPC|undefined;
 useEffect(()=>{
  if(!enabled)return;
  let live=true;
  const sync=()=>void rpc()?.().then(value=>{if(live)setLibrary(value)}).catch(()=>{});
  sync();
  window.addEventListener('tongpin-desktop-bridge-ready',sync);
  return()=>{live=false;window.removeEventListener('tongpin-desktop-bridge-ready',sync)};
 },[enabled]);
 async function update(action:'select'|'remove',id:string){
  const request=rpc();if(request)setLibrary(await request({action,id}));
 }
 async function importSkin(root:File[],folderName:string){
  const request=rpc();if(!request)return;
  const find=(name:string)=>root.find(file=>file.name.toLowerCase()===name);
  const manifestFile=find('skin.json'),file=find('sprite.png'),extra=find('idle-extra.png');
  if(!manifestFile||!file||!extra)throw Error(t(requiredSkinFiles));
  const weatherFiles=weatherAnimationKinds.map(kind=>{
   const filename=weatherAnimationFile(kind),image=find(filename);
   if(!image)throw Error(t(missingWeatherAnimation,filename));
   return {kind,image};
  });
  let name=folderName;
  try{
   if(manifestFile.size>4096)throw Error();
   const manifest=JSON.parse((await manifestFile.text()).replace(/^\uFEFF/,''));
   if(manifest?.format!==companionSkinFormat)throw Error();
   if(typeof manifest.name==='string'&&manifest.name.trim())name=manifest.name;
  }catch{throw Error(t('桌宠 skin.json 格式无效，请查看皮肤制作指南'))}
  const preview=await readSkinSheet(file,256,4,1024*1024,t(baseSheetError));
  await readSkinSheet(extra,128,4,384*1024,t(idleSheetError));
  const weatherAnimations:Record<string,string>={};
  for(const {kind,image} of weatherFiles){
   await readSkinSheet(image,weatherFrameSize,1,weatherAnimationLimit,t(invalidWeatherAnimation,image.name));
   weatherAnimations[kind]=await skinDataURL(image);
  }
  const [image,idleExtra]=await Promise.all([skinDataURL(file),skinDataURL(extra)]);
  setLibrary(await request({action:'import',skin:{name,image,preview,idleExtra,weatherAnimations}}));
 }
 return {...library,update,importSkin};
}
const companionSizes=[80,100,125];
const companionSwitches=[
 ['portrait','其他成员说话时翻成头像','关闭后用桌宠表情提示。自己的声音不触发桌宠。'],
 ['dance','随音乐律动','播放一起听时，桌宠会跟着节奏动。'],
 ['playerHover','悬停歌曲封面展开播放器','关闭后，可从桌宠右键菜单打开播放器。'],
 ['dim','闲置时半透明',''],
 ['clock','显示日期和时间','在桌宠底部显示本机日期和时间。'],
 ['locked','锁定桌宠','锁定后点击会穿过桌宠。将鼠标移到桌宠上，点左侧的小锁解锁。'],
] as const;
export function CompanionSkinSetting({library,preferences,onError}:{library:ReturnType<typeof useCompanionSkin>,preferences:CompanionPreferences,onError:(message:string)=>void}){
 const input=useRef<HTMLInputElement>(null),[busy,setBusy]=useState(false),[guide,setGuide]=useState(false);
 const working=useRef(false),dragDepth=useRef(0);
 const [dragging,setDragging]=useState(false),[importing,setImporting]=useState(false),[imported,setImported]=useState(false);
 const [view,setView]=useState<'appearance'|'behavior'>('appearance');
 const [remove,setRemove]=useState<Skin|null>(null);
 const {skin,skins,update,importSkin}=library;
 function apply(action:()=>Promise<void>){
  if(working.current)return;
  working.current=true;setBusy(true);
  void action().catch(error=>onError((error as Error).message)).finally(()=>{working.current=false;setBusy(false)});
 }
 function importFolder(read:()=>Promise<{files:File[],name:string}>){
  apply(async()=>{
   setImporting(true);setImported(false);
   try{
    const {files,name}=await read();
    await importSkin(files,name);
    setImported(true);
   }finally{setImporting(false)}
  });
 }
 function change(event:ChangeEvent<HTMLInputElement>){
  const files=Array.from(event.target.files||[]);
  event.target.value='';
  if(files.length)importFolder(async()=>({
   name:files[0].webkitRelativePath.split('/')[0],
   files:files.filter(file=>file.webkitRelativePath.split('/').length===2),
  }));
 }
 function dragEnter(event:ReactDragEvent){
  if(!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();
  dragDepth.current++;
  if(!working.current)setDragging(true);
 }
 function dragOver(event:ReactDragEvent){
  if(!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();
  event.dataTransfer.dropEffect=working.current?'none':'copy';
 }
 function dragLeave(){
  dragDepth.current=Math.max(0,dragDepth.current-1);
  if(!dragDepth.current)setDragging(false);
 }
 function drop(event:ReactDragEvent){
  if(!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();event.stopPropagation();
  dragDepth.current=0;setDragging(false);
  const {items}=event.dataTransfer,entry=items.length===1&&items[0].webkitGetAsEntry?.();
  importFolder(async()=>{
   if(!entry||!entry.isDirectory)throw Error(t(folderDropError));
   return {files:await droppedSkinFiles(entry as FileSystemDirectoryEntry),name:entry.name};
  });
 }
 if(guide)return <section className="desktop-skin-setting" id="desktop-skin-setting" aria-label={t('桌宠皮肤制作指南')}>
  <CompanionSkinGuide onBack={()=>setGuide(false)}/>
 </section>;
 return <section className="desktop-skin-setting" id="desktop-skin-setting" tabIndex={-1} aria-label={t('声栖桌宠模式')}>
  <div className="desktop-skin-header">
   <span className="desktop-skin-preview"><SkinSprite skin={skin}/></span>
   <div><h3>{t('声栖桌宠模式')}</h3><p>{skin?.name||t('默认笑脸')}</p></div>
   <button type="button" className="desktop-skin-guide" onClick={()=>setGuide(true)}><BookOpen size={14}/>{t('桌宠皮肤制作指南')}</button>
  </div>
  <div className="desktop-pet-tabs" role="group" aria-label={t('声栖桌宠模式')}>
   <button type="button" aria-pressed={view==='appearance'} onClick={()=>setView('appearance')}>{t('外观')}</button>
   <button type="button" aria-pressed={view==='behavior'} onClick={()=>setView('behavior')}>{t('显示与互动')}</button>
  </div>
  {view==='appearance'?<>
  <div className="desktop-skin-library">
   <header><h4>{t('桌宠库')}</h4><button type="button" className="button small outline" disabled={busy}
    onClick={()=>input.current?.click()}><Plus size={15}/>{t('导入桌宠文件夹')}</button></header>
   <input type="file" ref={input} {...({webkitdirectory:'',directory:''} as any)} multiple hidden aria-label={t('选择桌宠文件夹')} onChange={change}/>
   <div className="desktop-skin-library-grid" data-dragging={dragging||undefined} onDragEnter={dragEnter} onDragOver={dragOver} onDragLeave={dragLeave} onDrop={drop}>
    {[null,...skins].map(option=>{
     const id=option?.id||'',chosen=(skin?.id||'')===id;
     return <div className="desktop-skin-card" data-selected={chosen||undefined} key={id}>
      <button type="button" className="desktop-skin-card-pick" disabled={busy} aria-pressed={chosen} aria-label={option?.name||t('默认笑脸')}
       onClick={()=>!chosen&&apply(()=>update('select',id))}>
       <span className="desktop-skin-card-image">{option?.preview?<img src={option.preview} alt=""/>:<SkinSprite skin={option}/>}</span>
       <span className="desktop-skin-card-name" title={option?.name||t('默认笑脸')}>{option?.name||t('默认笑脸')}</span>
       {chosen&&<Check size={12} aria-hidden="true" className="desktop-skin-selected"/>}
      </button>
      {option&&<div className="desktop-skin-actions">
       <button type="button" disabled={busy} aria-label={t('导出皮肤 {0}',option.name)} title={t('导出皮肤 {0}',option.name)} onClick={()=>apply(()=>exportCompanionSkin(option))}><Download size={13}/></button>
       <button type="button" disabled={busy} aria-label={t('删除皮肤 {0}',option.name)} title={t('删除皮肤 {0}',option.name)} onClick={()=>setRemove(option)}><Trash2 size={13}/></button>
      </div>}
     </div>;
    })}
    <button type="button" className="desktop-skin-drop" disabled={busy} aria-label={t('拖入或选择桌宠文件夹')} onClick={()=>input.current?.click()}>
     {importing?<LoadingRing size={19}/>:imported&&!dragging?<Check size={19}/>:<ImagePlus size={19}/>}
     <span role="status">{t(importing?'正在处理桌宠皮肤…':dragging?'松开鼠标即可导入':imported?'皮肤已保存到声栖':'拖入桌宠文件夹')}</span>
    </button>
   </div>
   {busy&&!importing&&<p role="status">{t('正在处理桌宠皮肤…')}</p>}
   {remove&&<div className="desktop-skin-confirm" role="alert">
    <p>{t('确定删除「{0}」这套桌宠皮肤？',remove.name)}</p>
    <button type="button" className="text-button" onClick={()=>setRemove(null)}>{t('取消')}</button>
    <button type="button" className="button small danger-button" disabled={busy}
      onClick={()=>apply(async()=>{await update('remove',remove.id);setRemove(null);setImported(false)})}>{t('删除')}</button>
   </div>}
  </div>
  <div className="desktop-skin-size" role="group" aria-label={t('桌宠大小')}>
   <strong>{t('桌宠大小')}</strong>
   <div>{companionSizes.map(size=><button type="button" key={size} aria-pressed={size===preferences.size}
    onClick={()=>setCompanionPreference('size',size)}>{size}%</button>)}</div>
  </div>
  </>:<>
  <div className="desktop-skin-size" role="group" aria-label={t('桌宠显示范围')}>
   <strong>{t('桌宠显示范围')}</strong>
   <div>
    <button type="button" aria-pressed={!preferences.pinned} onClick={()=>setCompanionPreference('pinned',false)}>{t('仅桌面')}</button>
    <button type="button" aria-pressed={preferences.pinned} onClick={()=>setCompanionPreference('pinned',true)}>{t('始终置顶')}</button>
   </div>
  </div>
  {preferences.pinned&&<p className="desktop-companion-display-hint">{t('置顶支持无边框全屏。独占全屏时，桌宠可显示在另一台显示器。')}</p>}
  <div className="desktop-companion-preferences">
   {companionSwitches.map(([key,label,hint])=><label key={key}>
    <span><strong>{t(label)}</strong>{hint&&<small>{t(hint)}</small>}</span>
    <input type="checkbox" aria-label={t(label)} checked={preferences[key]} onChange={event=>setCompanionPreference(key,event.target.checked)}/>
   </label>)}
  </div>
  </>}
 </section>;
}

const skinGuideURL='/desktop-companion-skin-guide.md';
function CompanionSkinGuide({onBack}:{onBack:()=>void}){
 const [guide,setGuide]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{
  const request=new AbortController();
  void fetch(skinGuideURL,{signal:request.signal}).then(response=>{
   if(!response.ok)throw Error();
   return response.text();
  }).then(setGuide).catch(()=>{if(!request.signal.aborted)setFailed(true)});
  return()=>request.abort();
 },[]);
 return <>
  <h3>{t('桌宠皮肤制作指南')}</h3>
  <div className="desktop-skin-guide-actions">
   <button type="button" className="text-button" onClick={onBack}>{t('返回全局设置')}</button>
   <a className="button small outline" href={skinGuideURL} download="声栖桌宠皮肤制作指南.md">{t('下载参考文档')}</a>
  </div>
  {guide?<article className="robot-guide"><pre>{guide}</pre></article>:
   <p role="status">{t(failed?'无法加载桌宠皮肤指南':'正在加载桌宠皮肤指南…')}</p>}
 </>;
}

type Peer={id:string,name:string,avatar?:string};
export type CompanionChannelChoice={key:string,name:string,detail:string,disabled?:boolean,selected?:boolean,onJoin:()=>Promise<void>};
type Props={channel:string,mic:boolean,deaf:boolean,self:string,peers:Peer[],skin:Skin|null,music:CompanionMusic|null,weatherKind?:WeatherKind,weatherEffects?:WeatherEffects,
 micLocked:boolean,audioLocked:boolean,preferences:CompanionPreferences,nativePet:boolean,visible:boolean,channels:CompanionChannelChoice[],
 onMic:()=>void,onAudio:()=>void,onSkin:()=>void,onInvite:()=>void};

function useSpeakerPortrait(peers:Peer[],active:ReadonlySet<string>,self:string,showPortrait:boolean,nativePet:boolean){
 const [portrait,setPortrait]=useState<Peer|null>(null);
 const [turning,setTurning]=useState(false);
 const shown=useRef(''),latest=useRef<Peer|undefined>(undefined);
 const otherSpeaker=(peer:Peer)=>peer.id!==self&&active.has(peer.id);
 const previous=latest.current?.id;
 const requested=peers.find(peer=>peer.id===previous&&otherSpeaker(peer))||peers.find(otherSpeaker);
 latest.current=requested;
 const target=showPortrait?requested?.id||'':'';
 useEffect(()=>{
  if(nativePet)return;
  setTurning(false);
  if(shown.current===target)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let middle:ReturnType<typeof setTimeout>|undefined,finish:ReturnType<typeof setTimeout>|undefined;
  function swap(){
   const next=showPortrait?latest.current:null;
   if((next?.id||'')!==target)return;
   shown.current=target;
   setPortrait(next||null);
  }
  const hold=setTimeout(()=>{
   if(reduced){swap();return}
   setTurning(true);
   middle=setTimeout(swap,130);
   finish=setTimeout(()=>setTurning(false),280);
  },target?0:150);
  return()=>{clearTimeout(hold);clearTimeout(middle);clearTimeout(finish)};
 },[target,showPortrait,nativePet]);
 return {portrait:showPortrait?portrait:null,turning:showPortrait&&turning,speaker:requested};
}

// The music meter is an unconnected output fed only by the existing room track.
// It never starts capture or becomes part of the audible playback graph.
function useCompanionRhythm(stream:MediaStream|undefined,playing:boolean,face:RefObject<HTMLSpanElement|null>,nativePet:boolean){
 useEffect(()=>{
  if(!playing||!stream||!window.AudioContext||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  let audio:AudioContext|undefined,source:MediaStreamAudioSourceNode|undefined;
  let timer:ReturnType<typeof setInterval>|undefined,beat:Animation|undefined;
  function clear(){
   clearInterval(timer);beat?.cancel();source?.disconnect();
   if(audio)void audio.close().catch(()=>{});
   audio=source=undefined;
  }
  function resume(){if(audio?.state==='suspended')void audio.resume().catch(()=>{})}
  function attach(){
   clear();
   if(document.hidden&&!nativePet||!stream?.getAudioTracks().length)return;
   try{
    audio=new AudioContext();
    source=audio.createMediaStreamSource(stream);
    const meter=audio.createAnalyser();
    meter.fftSize=1024;meter.minDecibels=-78;meter.maxDecibels=-16;meter.smoothingTimeConstant=.24;
    source.connect(meter);
    const bins=new Uint8Array(meter.frequencyBinCount);
    const end=Math.max(3,Math.round(240*meter.fftSize/audio.sampleRate));
    let average=0,last=0,lastBeat=-Infinity;
    timer=setInterval(()=>{
     if(!nativePet&&!face.current||audio?.state!=='running')return;
     meter.getByteFrequencyData(bins);
     let energy=0;
     for(let band=1;band<end;band++)energy+=bins[band];
     energy/=end-1;
     const now=performance.now();
     if(energy>Math.max(25,average*1.15)&&energy>last+8&&now-lastBeat>=220){
      lastBeat=now;
      if(nativePet){desktopCommand('companion-beat');return}
      beat?.cancel();
      beat=face.current?.animate([{transform:'scale(1)'},{transform:'scale(1.09, .93)',offset:.22},{transform:'scale(1)'}],
       {duration:240,easing:'cubic-bezier(.22,.8,.32,1)'});
      if(beat)beat.id='tongpin-music-beat';
     }
     average+=.15*(energy-average);last=energy;
    },40);
    resume();
   }catch{clear()}
  }
  attach();
  stream.addEventListener('addtrack',attach);stream.addEventListener('removetrack',attach);
  if(!nativePet)document.addEventListener('visibilitychange',attach);
  window.addEventListener('pointerdown',resume,true);
  return()=>{
   clear();
   stream.removeEventListener('addtrack',attach);stream.removeEventListener('removetrack',attach);
   document.removeEventListener('visibilitychange',attach);window.removeEventListener('pointerdown',resume,true);
  };
 },[stream,playing,face,nativePet]);
}

function usePetThumbnail(source:string|undefined){
 const [thumbnail,setThumbnail]=useState({source:'',data:''});
 useEffect(()=>{
  if(!source)return;
  try{
   const url=new URL(source,location.origin);
   if(url.origin!==location.origin&&!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(source))return;
  }catch{return}
  const image=new Image();
  image.onload=()=>{
   const canvas=document.createElement('canvas');
   canvas.width=canvas.height=64;
   const side=Math.min(image.naturalWidth,image.naturalHeight);
   if(!side)return;
   try{
    canvas.getContext('2d')?.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,64,64);
    const data=canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
    if(data.length<=32768)setThumbnail({source,data});
   }catch{}
  };
  image.src=source;
  return()=>{image.onload=null};
 },[source]);
 return thumbnail.source===source?thumbnail.data:'';
}

export function DesktopCompanion({channel,mic,deaf,self,peers,skin,music,weatherKind,weatherEffects,micLocked,audioLocked,preferences,nativePet,visible,channels,onMic,onAudio,onSkin,onInvite}:Props){
 const active=useSpeakingPeers();
 const [hover,setHover]=useState(false),[expanded,setExpanded]=useState(false),[expandLeft,setExpandLeft]=useState(false),[queue,setQueue]=useState(false),[tap,setTap]=useState(false),[leaving,setLeaving]=useState(false);
 const [playerPhase,setPlayerPhase]=useState<'waiting'|'opening'|'closing'>('waiting'),[queueAbove,setQueueAbove]=useState(false);
 const shrink=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),tapTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const coverTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const leavingRef=useRef(false);
 const musicRef=useRef(music);musicRef.current=music;
 const inside=useRef(false),dance=useRef<HTMLSpanElement>(null);
 const openedFromMenu=useRef(false),expandedRef=useRef(false);
 const playerDraggedAt=useRef(0);
 expandedRef.current=expanded;
 const [menu,setMenu]=useState(false),menuOpen=useRef(false),menuRef=useRef<HTMLDivElement>(null);
 const [channelMenu,setChannelMenu]=useState(false),[joining,setJoining]=useState(''),[joinError,setJoinError]=useState('');
 const joinPending=useRef(false);
 const {portrait,turning,speaker}=useSpeakerPortrait(peers,active,self,preferences.portrait,nativePet);
 const nativeSpeaker=preferences.portrait?speaker:undefined;
 const listening=!!music?.playing&&!music.paused;
 const idle=usePetIdle(!nativePet&&visible&&!hover&&!tap&&!speaker&&!listening&&!menu&&!expanded&&!leaving,weatherKind,skin?.id);
 const animatingMusic=listening&&preferences.dance;
 const petAvatar=usePetThumbnail(nativePet&&visible?nativeSpeaker?.avatar:undefined);
 const petCover=usePetThumbnail(nativePet&&visible?music?.cover:undefined);
 const hasMusic=!!music;
 const canHoverPlayer=hasMusic&&preferences.playerHover&&!preferences.locked;
 const nativeHandlers=useRef<(action:string)=>void>(()=>{});
 nativeHandlers.current=action=>{
  if(leavingRef.current)return;
  if(action==='menu'){if(!joinPending.current)openMenu();return}
  if(action==='cover-hover'&&canHoverPlayer&&!menuOpen.current&&!expandedRef.current)openPlayer();
  if(action==='mic'&&!micLocked)onMic();
  if(action==='audio'&&!audioLocked)onAudio();
 };
 useEffect(()=>{
  if(!nativePet||!visible)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  function sync(){
   desktopCommand('companion-appearance',{
    skin:skin?.id||'',channel:channel.slice(0,100),mic:String(mic),deaf:String(deaf),micLocked:String(micLocked),audioLocked:String(audioLocked),
    speaking:String(!!speaker),speaker:nativeSpeaker?.id||'',initial:[...(nativeSpeaker?.name||'')][0]||'',avatar:petAvatar,
    music:String(hasMusic),playing:String(listening),cover:petCover,reduced:String(reduced.matches),weather:weatherKind||'',
    windy:String(!!weatherEffects?.windy),thunder:String(!!weatherEffects?.thunder),
   });
  }
  sync();
  reduced.addEventListener('change',sync);
  return()=>reduced.removeEventListener('change',sync);
 },[nativePet,visible,skin?.id,channel,mic,deaf,micLocked,audioLocked,!!speaker,nativeSpeaker?.id,nativeSpeaker?.name,petAvatar,hasMusic,listening,petCover,
  weatherKind,weatherEffects?.windy,weatherEffects?.thunder]);
 useCompanionRhythm(music?.stream,visible&&animatingMusic&&!leaving&&!menu&&!expanded,dance,nativePet);
 useEffect(()=>{
  if(expanded&&!music){desktopCommand('shrink',{instant:'true'});setExpanded(false);setQueue(false)}
  },[!!music,expanded]);
  useEffect(()=>()=>clearTimeout(coverTimer.current),[canHoverPlayer,expanded,menu,leaving]);
 useEffect(()=>{
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return;
   event.preventDefault();
   if(menuOpen.current)closeMenu();else if(expandedRef.current)shrinkPlayer();else leaveCompanion();
  };
  const off=onDesktopMessage('tongpin-companion-direction',value=>{setExpandLeft(!!value.left);setQueueAbove(!!value.queueAbove)});
  const offPlayer=onDesktopMessage('tongpin-companion-player',value=>{
   if(value.action==='opening'||value.action==='closing')setPlayerPhase(value.action);
   if(value.action==='dragging'||value.action==='placed')playerDraggedAt.current=Date.now();
  });
  const offMenu=onDesktopMessage('tongpin-companion-collapse',()=>{
   clearTimeout(shrink.current);
   musicRef.current?.loadQueue?.(false);
   menuOpen.current=false;inside.current=false;setMenu(false);setQueue(false);setHover(false);setExpanded(false);setPlayerPhase('waiting');
   setChannelMenu(false);setJoinError('');
  });
  const offInput=onDesktopMessage('tongpin-companion-input',value=>nativeHandlers.current(value.action));
  const offFarewell=onDesktopMessage('tongpin-companion-farewell',startFarewell);
  window.addEventListener('keydown',escape);
  return()=>{off();offPlayer();offMenu();offInput();offFarewell();clearTimeout(shrink.current);clearTimeout(coverTimer.current);clearTimeout(tapTimer.current);musicRef.current?.loadQueue?.(false);window.removeEventListener('keydown',escape)};
 },[]);
 useLayoutEffect(()=>{
  if(!menu)return;
  desktopCommand('companion-menu');
  const focusMenu=()=>{if(document.hasFocus())menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true})};
  focusMenu();
  window.addEventListener('focus',focusMenu);
  return()=>window.removeEventListener('focus',focusMenu);
 },[menu,channelMenu]);
 useLayoutEffect(()=>{
  if(expanded&&!menu)desktopCommand('expand',{menu:String(openedFromMenu.current)});
 },[expanded,menu]);
 function openPlayer(fromMenu=false){
  openedFromMenu.current=fromMenu;
  setPlayerPhase(nativePet?'waiting':'opening');
  setExpanded(true);
 }
 function shrinkPlayer(){
  if(nativePet){desktopCommand('shrink');return}
  musicRef.current?.loadQueue?.(false);
  setQueue(false);setHover(false);setExpanded(false);setPlayerPhase('waiting');desktopCommand('shrink');
 }
 function openMenu(){
  if(menuOpen.current||leavingRef.current)return;
  clearTimeout(shrink.current);menuOpen.current=true;
  setQueue(false);setExpanded(false);setHover(false);setPlayerPhase('waiting');musicRef.current?.loadQueue?.(false);
  setChannelMenu(false);setJoinError('');setMenu(true);
 }
 function closeMenu(action?:()=>void){
  if(!menuOpen.current||joinPending.current)return;
  menuOpen.current=false;inside.current=false;setMenu(false);setHover(false);setExpanded(false);
  desktopCommand('companion-menu-close');action?.();
 }
 async function joinChoice(choice:CompanionChannelChoice){
  if(joinPending.current||choice.disabled)return;
  joinPending.current=true;
  setJoining(choice.key);setJoinError('');
  desktopCommand('companion-joining',{active:'true'});
  let succeeded=false;
  try{await choice.onJoin();succeeded=true}
  catch(error){setJoinError((error as Error).message||t('无法连接频道'))}
  finally{
   joinPending.current=false;setJoining('');
   desktopCommand('companion-joining',{active:'false'});
   if(succeeded)closeMenu();
  }
 }
 function leaveCompanion(){
  startFarewell();
  desktopCommand('companion-farewell');
 }
 function startFarewell(){
  if(leavingRef.current)return;
  leavingRef.current=true;
  clearTimeout(shrink.current);clearTimeout(tapTimer.current);
  menuOpen.current=false;inside.current=false;
  musicRef.current?.loadQueue?.(false);
  setMenu(false);setQueue(false);setHover(false);setExpanded(false);setLeaving(true);
 }
 function moveMenuFocus(event:ReactKeyEvent){
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  event.preventDefault();
  const buttons=[...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')||[])];
  const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
  buttons[next]?.focus();
 }
 function menuItem(label:string,icon:ReactNode,action:()=>void,disabled=false){
  return <button type="button" role="menuitem" disabled={disabled} onClick={()=>closeMenu(action)}><span>{icon}</span>{label}</button>;
 }
 function reveal(){
  if(menuOpen.current||leavingRef.current)return;
  clearTimeout(shrink.current);inside.current=true;
  setHover(true);desktopCommand('hover');
 }
 function hoverCover(){
  if(!canHoverPlayer||menuOpen.current||leavingRef.current)return;
  clearTimeout(coverTimer.current);
  coverTimer.current=setTimeout(()=>{
   if(!menuOpen.current&&!expandedRef.current&&!leavingRef.current)openPlayer();
  },340);
 }
 function collapse(){
  inside.current=false;
  if(leavingRef.current)return;
  clearTimeout(shrink.current);
  shrink.current=setTimeout(()=>{
   if(inside.current||menuOpen.current)return;
   shrinkPlayer();desktopCommand('idle');
  },260);
 }
 function animate(){
  clearTimeout(tapTimer.current);setTap(true);tapTimer.current=setTimeout(()=>setTap(false),450);
 }
 function toggleQueue(){
  if(!music?.loadQueue)return;
  music.loadQueue(!queue);setQueue(!queue);
  if(nativePet)desktopCommand('companion-player-queue',{open:String(!queue)});
 }
 const petSpeaking=!preferences.portrait&&!!speaker;
 const stage=tap?'tap':hover?'hover':'idle';
 const cover=music?.cover;
 const showClock=preferences.clock&&!leaving;
 if(menu)return <section className="desktop-companion-menu-shell" data-native={nativePet||undefined} aria-label={t('声栖模式')}
  onPointerDown={event=>{if(event.target===event.currentTarget)closeMenu()}}
  onContextMenu={event=>{event.preventDefault();event.stopPropagation();closeMenu()}}>
  <div className="tp-context-menu companion-context-menu" role="menu" aria-label={t('桌宠快捷操作')} ref={menuRef} onKeyDown={moveMenuFocus}>
   {channelMenu?<div className="companion-join">
    <button type="button" className="companion-menu-back" disabled={!!joining} onClick={()=>{setJoinError('');setChannelMenu(false)}}><ArrowLeft size={15}/>{t('返回快捷操作')}</button>
    <div className="tp-context-title">{t('加入频道')}</div>
    {channels.map(choice=><button type="button" role="menuitem" className="companion-channel-choice" key={choice.key}
     disabled={choice.disabled||!!joining} onClick={()=>void joinChoice(choice)}>
     {joining===choice.key?<LoadingRing size={16}/>:<Headphones size={16}/>}
     <span className="companion-channel-label"><strong title={choice.name}>{choice.name}</strong><small>{choice.detail}</small></span>{choice.selected&&<Check size={13}/>}
    </button>)}
    {!channels.length&&<p>{t('暂无可加入的频道')}</p>}
    {joinError&&<p role="alert" className="companion-join-error">{joinError}</p>}
    <button type="button" role="menuitem" disabled={!!joining} onClick={()=>closeMenu(onInvite)}><Link2 size={15}/>{t('使用邀请码加入')}</button>
   </div>:<>
   <div className="tp-context-title">{t('桌宠快捷操作')}</div>
   <button type="button" role="menuitem" onClick={()=>setChannelMenu(true)}><span><Headphones size={15}/></span>{t('加入频道')}<ChevronRight className="companion-menu-arrow" size={13}/></button>
   {channel&&<>
    {menuItem(t(mic?'关闭麦克风':'开启麦克风'),<MicrophoneIcon peer={self} enabled={mic} size={15}/>,onMic,micLocked)}
    {menuItem(t(deaf?'开启房间声音':'关闭房间声音'),deaf?<VolumeX size={15}/>:<Volume2 size={15}/>,onAudio,audioLocked)}
   </>}
   {menuItem(t(preferences.pinned?'取消桌宠置顶':'桌宠置顶'),preferences.pinned?<PinOff size={15}/>:<Pin size={15}/>,()=>setCompanionPreference('pinned',!preferences.pinned))}
   {menuItem(t(preferences.locked?'解锁桌宠':'锁定桌宠'),preferences.locked?<LockKeyholeOpen size={15}/>:<LockKeyhole size={15}/>,()=>setCompanionPreference('locked',!preferences.locked))}
   {music&&menuItem(t('打开迷你播放器'),<Music2 size={15}/>,()=>openPlayer(true))}
   {menuItem(t('更换桌宠皮肤'),<ImagePlus size={15}/>,onSkin)}
   <div className="companion-size-options" role="group" aria-label={t('桌宠大小')}>
    <span>{t('桌宠大小')}</span>
    <div>{companionSizes.map(value=><button type="button" role="menuitemradio" key={value} aria-checked={value===preferences.size}
     onClick={()=>closeMenu(()=>setCompanionPreference('size',value))}>{value}%</button>)}</div>
   </div>
   <div className="tp-context-section">
    {menuItem(t('收进托盘'),<Minimize size={15}/>,()=>desktopCommand('companion-hide'))}
    {menuItem(t('退出桌宠模式'),<Maximize size={15}/>,leaveCompanion)}
   </div>
   </>}
  </div>
 </section>;
 if(nativePet&&(!expanded||!music))return null;
 return <section className={'desktop-companion'+(expanded?' is-expanded':'')+(expanded&&expandLeft?' expands-left':'')+(leaving?' is-leaving':'')} aria-label={t('声栖模式')}
  data-native={nativePet||undefined} data-clock={showClock||undefined}
  data-player-phase={expanded?playerPhase:undefined} data-queue-above={queue&&queueAbove||undefined}
  style={{'--companion-scale':nativePet?1:preferences.size/100} as CSSProperties}
  onPointerEnter={nativePet?undefined:reveal} onPointerLeave={nativePet?undefined:collapse}
  onContextMenu={event=>{event.preventDefault();event.stopPropagation();openMenu()}}
  onKeyDown={event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();openMenu()}}}
  onPointerDown={event=>{
   if(leavingRef.current||event.button!==0)return;
   const target=event.target as HTMLElement;
   if(nativePet){
    if(expanded&&!target.closest('button:not(.companion-cover),input,.companion-queue')){
     const dpi=window.devicePixelRatio;
     desktopCommand('companion-player-drag',{x:String(Math.round(event.clientX*dpi)),y:String(Math.round(event.clientY*dpi))});
    }
   }else if(!target.closest('button,input'))desktopCommand('drag');
  }}>
  <div className="companion-layout">
  {leaving?
   <div className="companion-farewell">
    <span className="companion-goodbye" role="status">{t('拜拜！')}</span>
    <span className="companion-farewell-face"><SkinSprite skin={skin} row="tap"/></span>
    <span className="companion-hand"><Hand size={19} aria-hidden="true"/></span>
   </div>:
   expanded&&music?
   <div className="companion-player">
    <button type="button" className="companion-cover" aria-label={t('双击返回声栖')} title={t('双击返回声栖')}
     onDoubleClick={()=>{if(Date.now()-playerDraggedAt.current>420)leaveCompanion()}} onKeyDown={event=>{if(event.key==='Enter')leaveCompanion()}}>{cover?<img src={cover} alt=""/>:<Music2 size={22}/>}</button>
    <div className="companion-song"><strong title={music.title}>{music.title}</strong><small>{music.detail}</small></div>
    <button type="button" className="companion-close" aria-label={t('收起播放器')} title={t('收起播放器')} onClick={shrinkPlayer}><X size={14}/></button>
    <div className="companion-transport">
     {music.control&&<>
      <button type="button" aria-label={t('上一首')} title={t('上一首')} disabled={!music.canControl||music.canPrevious===false} onClick={()=>music.control?.('prev')}><SkipBack size={15}/></button>
      <button type="button" className="companion-play" aria-label={t(music.paused?'继续播放':'暂停播放')} title={t(music.paused?'继续播放':'暂停播放')}
       disabled={!music.canControl||!music.paused&&!music.playing} onClick={()=>music.control?.(music.paused?'resume':'pause')}>{music.paused?<Play size={16}/>:<Pause size={16}/>}</button>
      <button type="button" aria-label={t('下一首')} title={t('下一首')} disabled={!music.canControl} onClick={()=>music.control?.('next')}><SkipForward size={15}/></button>
      <button type="button" aria-label={t('播放歌单')} title={t('播放歌单')} aria-expanded={queue} onClick={toggleQueue}><ListMusic size={17}/></button>
     </>}
     {music.stop&&<button type="button" className="companion-stop" onClick={music.stop}>{t('停止共享')}</button>}
     {!music.control&&!music.stop&&<span className="companion-live"><AudioLines size={15}/>{t('一起听')}</span>}
     <input type="range" className="companion-music-volume" aria-label={t('音乐音量')} title={t('音乐音量')}
      min="0" max="1" step=".05" value={music.volume} onChange={event=>music.onVolume(Number(event.target.value))}/>
    </div>
    {queue&&<div className="companion-queue" aria-label={t('播放歌单')}>
     {music.queue?.length?music.queue.map((track,index)=><span key={index} title={[track.title,track.artist].filter(Boolean).join(' · ')}>{index+1}. {track.title}</span>):
      <span>{t(music.queueSize?'正在加载歌单…':'歌单是空的')}</span>}
    </div>}
   </div>:
   <>
    {channel&&<span className="companion-channel" title={channel}>{channel}</span>}
    <button type="button" className="companion-avatar" aria-label={t('双击返回声栖')} title={speaker?.name||t('双击返回声栖')}
     onClick={animate} onDoubleClick={leaveCompanion} onKeyDown={event=>{if(event.key==='Enter')leaveCompanion()}}>
     <span className="companion-turn" data-turning={turning||undefined}>
      {portrait?<span className="companion-media-avatar" data-peer={portrait.id}>
       {portrait.avatar?<img src={portrait.avatar} alt=""/>:portrait.name.slice(0,1).toUpperCase()}
      </span>:
       <span className="companion-dance" ref={dance} data-listening={animatingMusic&&!petSpeaking||undefined} data-speaking={petSpeaking||undefined}>
        <span className="companion-face" data-motion={stage}>
         <SkinSprite skin={skin} row={petSpeaking?'tap':listening?'hover':stage} idle={idle} weather={weatherKind} weatherEffects={weatherEffects}/>
        </span>
       </span>}
     </span>
      {(portrait||petSpeaking)&&<span className="companion-voice-wave" data-with-art={hasMusic||undefined} data-active={petSpeaking||!!portrait&&active.has(portrait.id)||undefined} aria-hidden="true">
      <i/><i/><Mic size={12}/>
      </span>}
      {hasMusic&&<span className="companion-wave companion-music-badge" aria-hidden="true"
       data-hoverable={canHoverPlayer||undefined} onPointerEnter={hoverCover} onPointerLeave={()=>clearTimeout(coverTimer.current)}>
      {cover?<img src={cover} alt=""/>:<Music2 size={13}/>}
      </span>}
    </button>
   </>}
  {!leaving&&(channel||expanded&&showClock)&&<div className="companion-call">
   {expanded&&channel&&<><Headphones className="companion-channel-symbol" size={12}/><span title={channel}>{channel}</span></>}
   {expanded&&showClock&&<CompanionDateTime/>}
   {channel&&<>
   <button type="button" aria-label={t(mic?'关闭麦克风':'开启麦克风')} aria-pressed={mic} disabled={micLocked} onClick={onMic}><MicrophoneIcon peer={self} size={14} enabled={mic}/></button>
   <button type="button" aria-label={t(deaf?'开启房间声音':'关闭房间声音')} aria-pressed={!deaf} disabled={audioLocked} onClick={onAudio}>{deaf?<VolumeX size={14}/>:<Volume2 size={14}/>}</button>
   </>}
  </div>}
  {!nativePet&&!expanded&&showClock&&<CompanionDateTime/>}
  </div>
 </section>;
}

function CompanionDateTime(){
 const now=useClock(false);
 const pad=(value:number)=>String(value).padStart(2,'0');
 const date=[now.getFullYear(),pad(now.getMonth()+1),pad(now.getDate())].join('/');
 const time=pad(now.getHours())+':'+pad(now.getMinutes());
 return <time className="companion-clock" dateTime={now.toISOString()} aria-label={t('本机时间')+' '+date+' '+time}>
  <span>{date}</span><strong>{time}</strong>
 </time>;
}
