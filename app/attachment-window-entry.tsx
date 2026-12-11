import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FileWarning} from 'lucide-react';
import {initializeLanguage,subscribeLanguage,tr as t} from '../lib/language.mjs';
import type {ViewerFile} from '../lib/attachment-preview';
import {AttachmentViewer} from './components/AttachmentViewer';
import {ContextMenu} from './components/ContextMenu';
import {LoadingRing} from './components/LoadingRing';
import './attachment-media.css';
import './attachment-shared-controls.css';
import './attachment-window.css';
import './loading-ring.css';

type HostMessage=
 | {type:'loading'|'unavailable'}
 | {type:'attachment',items:ViewerFile[],selected:string}
 | {type:'pin'|'native-busy',enabled:boolean}
 | {type:'notice',text:string}
 | {type:'save-edit',url:string,name:string}
 | {type:'download-status',outcome:string,original:boolean};

const bridge=(window as Window&{chrome?:{webview?:{
 postMessage(value:object):void,
 addEventListener(name:string,listener:(event:MessageEvent<HostMessage>)=>void):void,
 removeEventListener(name:string,listener:(event:MessageEvent<HostMessage>)=>void):void,
}}}).chrome?.webview;
const host=(action:string,fields:Record<string,string>={})=>bridge?.postMessage({action,...fields});
initializeLanguage();

function App(){
 const [file,setFile]=useState<ViewerFile|null>(null),[gallery,setGallery]=useState<ViewerFile[]>([]);
 const [state,setState]=useState(bridge?'loading':'unavailable'),[pinned,setPinned]=useState(false),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState(''),[,localeChanged]=useState(0);
 const timeout=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 function notify(text:string){
  clearTimeout(timeout.current);setNotice(text);
  timeout.current=setTimeout(()=>setNotice(''),4800);
 }
 useEffect(()=>{
  const remove=subscribeLanguage(()=>localeChanged(n=>n+1));
  const receive=(event:MessageEvent<HostMessage>)=>{
   const data=event.data;
   if(data.type==='attachment'){
    const selected=data.items.find(item=>item.id===data.selected);
    if(!selected)return;
    setFile(selected);setGallery(data.items);setState('ready');setNotice('');
   }else if(data.type==='loading'||data.type==='unavailable'){setState(data.type);setFile(null);setNotice('')}
   else if(data.type==='pin')setPinned(data.enabled);
   else if(data.type==='notice')notify(data.text);
   else if(data.type==='native-busy')setBusy(data.enabled);
   else if(data.type==='save-edit'&&data.url.startsWith('blob:'+location.origin+'/')){
    const link=document.createElement('a');link.href=data.url;link.download=data.name;link.click();
   }else if(data.type==='download-status'){
    if(data.outcome==='started')notify(data.original?'正在下载原文件…':'正在保存编辑副本…');
    if(data.outcome==='complete')notify('下载完成');
    if(data.outcome==='failed')notify('下载中断，请重新下载');
   }
  };
  bridge?.addEventListener('message',receive);host('ready');
  return()=>{remove();bridge?.removeEventListener('message',receive);clearTimeout(timeout.current)};
 },[]);
 return <main className="attachment-window">
  {file&&state==='ready'?<AttachmentViewer key={file.url} file={file} gallery={gallery} host={host} nativeBusy={busy}
   pinned={pinned} notification={notice} onNotice={notify}/>:
   <div className="attachment-viewer-state" role="status">{state==='loading'?<>
    <LoadingRing size={24}/>{t('正在打开附件预览…')}
   </>:<><FileWarning size={24}/>{t('无法打开附件预览，请从聊天中重试。')}<button className="button small outline" onClick={()=>host('close')}>{t('关闭')}</button></>}</div>}
  <ContextMenu onError={text=>notify(text==='Document is not focused.'?'无法复制图片，请重试。':text)}/>
 </main>;
}

createRoot(document.getElementById('root')!).render(<App/>);
