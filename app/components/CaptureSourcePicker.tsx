'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import {Check,LayoutGrid,Monitor,RefreshCw,Volume2,X} from 'lucide-react';
import {LoadingRing} from './LoadingRing';
import {tr as t} from '../../lib/language.mjs';
import {cancelDesktopPicker,getDesktopScreenDetails,getDesktopThumbnail,listDesktopScreens,pickerCanceled,startDesktopScreen,
  type ChooseScreen,type DesktopScreen,type ScreenCapture,type ScreenPickerOptions,type ScreenSurface} from '../../lib/desktop-screen';

type Request={options:ScreenPickerOptions;signal:AbortSignal;complete:(value:ScreenCapture)=>void;cancel:()=>void};

export function useCaptureSourcePicker(){
  const [request,setRequest]=useState<Request|null>(null);
  const pending=useRef<Request|null>(null);
  const choose:ChooseScreen=options=>new Promise((resolve,reject)=>{
    if(options.signal?.aborted){reject(pickerCanceled());return;}
    if(pending.current){reject(Error(t('请先完成当前的共享选择')));return;}
    const controller=new AbortController();
    const finish=(value?:ScreenCapture)=>{
      if(pending.current!==next)return;
      pending.current=null;setRequest(null);
      options.signal?.removeEventListener('abort',next.cancel);
      if(value)resolve(value);
      else{controller.abort();reject(pickerCanceled());}
    };
    const next:Request={options,signal:controller.signal,complete:finish,cancel:()=>finish()};
    pending.current=next;setRequest(next);
    options.signal?.addEventListener('abort',next.cancel,{once:true});
  });
  useEffect(()=>()=>pending.current?.cancel(),[]);
  return {choose,request};
}

export function CaptureSourcePicker({request}:{request:Request}){
  const {options}=request;
  const [picker,setPicker]=useState(()=>crypto.randomUUID());
  const [sources,setSources]=useState<DesktopScreen[]>([]),[images,setImages]=useState<Record<string,string>>({});
  const [details,setDetails]=useState<Record<string,DesktopScreen>>({});
  const previewed=useRef(new Set<string>());
  const resolvedSources=useMemo(()=>sources.map(source=>details[source.id]||source),[sources,details]);
  const [surface,setSurface]=useState<ScreenSurface>(options.initial),[application,setApplication]=useState(''),[selected,setSelected]=useState('');
  const [audio,setAudio]=useState(options.audio),[quality,setQuality]=useState(options.quality);
  const [loading,setLoading]=useState(true),[starting,setStarting]=useState(false),[error,setError]=useState('');
  const dialog=useRef<HTMLElement>(null);
  const active=resolvedSources.find(source=>source.id===selected&&source.surface===surface);
  const matching=useMemo(()=>resolvedSources.filter(source=>source.surface===surface),[resolvedSources,surface]);
  const visible=useMemo(()=>matching.filter(source=>!application||source.application===application),[matching,application]);
  const windows=surface==='window'?matching:[];
  const apps=Array.from(new Map(windows.filter(source=>source.application).map(source=>[source.application!,source])).entries());
  const closing=useRef(request.cancel);
  closing.current=request.cancel;

  useEffect(()=>{
    const before=document.activeElement as HTMLElement|null;
    dialog.current?.focus();
    return ()=>{if(before?.isConnected)before.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');setSources([]);setImages({});setDetails({});previewed.current.clear();setSelected('');setApplication('');
    listDesktopScreens(picker,controller.signal).then(result=>{
      if(!controller.signal.aborted)setSources(result.sources.filter(source=>options.surfaces.includes(source.surface)));
    }).catch(error=>{if(!controller.signal.aborted)setError(t(error.message));})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>{controller.abort();cancelDesktopPicker(picker);};
  },[picker,options.surfaces]);
  useEffect(()=>{
    const controller=new AbortController();
    let index=0;
    const windows=sources.filter(source=>source.surface==='window');
    async function load(){
      while(index<windows.length&&!controller.signal.aborted){
        const source=windows[index++];
        try{
          const result=await getDesktopScreenDetails(picker,source.id,controller.signal);
          if(!controller.signal.aborted){
            setDetails(value=>({...value,[source.id]:result.source}));
            setApplication(value=>value&&value===source.application?result.source.application||value:value);
          }
        }catch{}
      }
    }
    void load();void load();
    return ()=>controller.abort();
  },[picker,sources]);
  useEffect(()=>{
    if(!visible.length||starting)return;
    const controller=new AbortController();
    let index=0;
    async function load(){
      while(index<visible.length&&!controller.signal.aborted){
        const {id}=visible[index++];
        if(previewed.current.has(id))continue;
        previewed.current.add(id);
        try{
          const result=await getDesktopThumbnail(picker,id,controller.signal);
          if(result.image&&!controller.signal.aborted)setImages(images=>({...images,[id]:result.image!}));
        }catch{if(controller.signal.aborted)previewed.current.delete(id);}
      }
    }
    void load();void load();
    return ()=>controller.abort();
  },[picker,visible,starting]);

  async function start(){
    if(!active||starting)return;
    setError('');setStarting(true);
    try{request.complete(await startDesktopScreen(picker,active,audio,quality,request.signal,options.adaptiveQuality,options.frameRate));}
    catch(error){
      if(!request.signal.aborted){setError(t((error as Error).message));setStarting(false);}
    }
  }
  function switchSurface(next:ScreenSurface){
    setSurface(next);setApplication('');setSelected('');setError('');
  }
  const surfaceText=(name:ScreenSurface)=>t(name==='window'?'应用窗口':'整个屏幕');
  return <div className="capture-source-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget&&!starting)request.cancel();}}>
    <section className="capture-source-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="capture-source-title" tabIndex={-1}
      onKeyDown={event=>{
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closing.current();}
        if(event.key==='Tab'){
          const nodes=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),select:not([disabled]),input:not([disabled])'));
          if(!nodes.length)return;
          if(event.shiftKey&&document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1)?.focus();}
          else if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0].focus();}
        }
      }}>
      <header className="capture-source-head">
        <span className="capture-source-symbol"><Monitor size={22}/></span>
        <div><h2 id="capture-source-title">{t(options.title)}</h2><p>{t('选择要分享给频道成员的画面')}</p></div>
        <button type="button" className="icon-btn" aria-label={t('刷新共享来源')} title={t('刷新共享来源')} disabled={loading||starting}
          onClick={()=>setPicker(crypto.randomUUID())}><RefreshCw size={17}/></button>
        <button type="button" className="icon-btn" aria-label={t('关闭')} onClick={request.cancel}><X size={20}/></button>
      </header>
      <div className="capture-source-nav">
<div className="capture-source-tabs" role="group" aria-label={t('共享范围')}>
          {options.surfaces.map(value=><button type="button" key={value} aria-pressed={value===surface} disabled={starting} onClick={()=>switchSurface(value)}>
            {value==='window'?<LayoutGrid size={16}/>:<Monitor size={16}/>}
            {surfaceText(value)}
          </button>)}
        </div>
        <span>{t('{0} 个来源',visible.length)}</span>
      </div>
      {surface==='window'&&apps.length>1&&<div className="capture-source-apps" role="group" aria-label={t('按应用筛选')}>
        <button type="button" aria-pressed={!application} disabled={starting} onClick={()=>{setApplication('');setSelected('');}}><LayoutGrid size={15}/>{t('全部')}</button>
        {apps.map(([name,source])=><button type="button" key={name} aria-pressed={application===name} disabled={starting} title={name}
          onClick={()=>{setApplication(name);setSelected('');}}>
          {source.icon?<img src={source.icon} alt=""/>:<Monitor size={15}/>}<span>{name}</span>
        </button>)}
      </div>}
      <div className="capture-source-scroll">
        {loading?<div className="capture-source-empty" role="status"><LoadingRing size={22}/>{t('正在查找共享来源…')}</div>:visible.length?
          <div className="capture-source-grid">
            {visible.map(source=><button type="button" className="capture-source-tile" key={source.id} disabled={starting}
              aria-pressed={selected===source.id} title={source.title} onClick={()=>{setSelected(source.id);setError('');}}>
              <div className="capture-source-preview">
                {images[source.id]?<img src={images[source.id]} alt="" draggable={false}/>:source.icon?<img className="capture-source-fallback" src={source.icon} alt=""/>:<Monitor size={34}/>}
                {selected===source.id&&<span className="capture-source-check"><Check size={15}/></span>}
                {source.minimized&&<span className="capture-source-minimized">{t('已最小化')}</span>}
              </div>
              <span className="capture-source-name"><strong>{source.title}</strong>
                <small>{source.application||source.width+' × '+source.height}</small>
              </span>
            </button>)}
          </div>:<div className="capture-source-empty">{t(surface==='window'?'没有可共享的窗口。打开应用后刷新列表。':'没有可用的屏幕。')}</div>}
      </div>
      <footer className="capture-source-foot">
        {error&&<p className="capture-source-error" role="alert">{error}</p>}
        {active?.minimized&&<p className="capture-source-hint">{t('开始共享时会恢复此窗口')}</p>}
        <div className="capture-source-options">
          <label className="capture-source-audio"><input type="checkbox" checked={audio} disabled={starting} onChange={event=>setAudio(event.target.checked)}/>
            <Volume2 size={16}/>{t(surface==='monitor'?'共享桌面声音':'共享应用声音')}
          </label>
          {options.allowQuality&&<label className="capture-source-quality">{t('画质')}<select value={quality} disabled={starting} onChange={event=>setQuality(event.target.value)}>
            <option value="720">720p</option><option value="1080">1080p</option><option value="1440">1440p</option><option value="2160">4K</option>
          </select></label>}
        </div>
        <div className="capture-source-actions">
          <button type="button" className="button outline" onClick={request.cancel}>{t('取消')}</button>
          <button type="button" className="button" disabled={!active||loading||starting} onClick={()=>void start()}>
            {starting&&<LoadingRing size={15}/>}{t(starting?'正在连接画面…':'开始共享')}
          </button>
        </div>
      </footer>
    </section>
  </div>;
}
