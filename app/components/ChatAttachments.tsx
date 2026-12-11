'use client';
import {ChannelStoragePanel,DiskSpaceWarning,FileQuotaBar,type ChannelStorageStatus} from './ChannelStoragePanel';
import {ChatBody} from './ChatBody';
import {AnnouncementCitation} from './AnnouncementCitation';
import {LoadingRing} from './LoadingRing';
import {profileFile,profileMessage} from '../../lib/room-profile';
import {tr as lt,getLanguage as uiLocale} from "../../lib/language.mjs";

import {useEffect,useState,useRef,type DragEvent,type FormEvent,type MouseEvent} from 'react';
import {FileText,Film,Image as ImageIcon,Play,MoreHorizontal,Folder,FolderOpen,FolderPlus,FolderInput,Search,Clock,Trash2,ChevronRight,Plus,RefreshCw,Upload,X} from 'lucide-react';
import {type ChannelFile,fileApi,fileSize,uploadFile} from '../../lib/client-files';
import {openContextMenu,type MenuItem} from './ContextMenu';
import {attachmentDesktop,DownloadAttachment} from './AttachmentDownload';
import {attachmentPreviewURL,isVideoAttachment} from '../../lib/attachment-preview';
export type FileActions={onPreview:(file:ChannelFile,gallery?:ChannelFile[])=>void,onContext:(file:ChannelFile,event:MouseEvent)=>void};
function AttachmentThumbnail({file,onPreview}:{file:ChannelFile,onPreview:()=>void}){
 const [failed,F]=useState(false),video=isVideoAttachment(file),url=file.senderSource&&!file.senderPreview&&!file.archived?'':attachmentPreviewURL(file,'thumb'),Icon=video?Film:ImageIcon;
 return <button type="button" className={'attachment-image'+(video?' for-video':'')} onClick={onPreview} aria-label={lt(video?'预览视频':'预览图片')+' '+file.name}>
  {url&&!failed?<img src={url} alt="" loading="lazy" decoding="async" onError={()=>F(true)}/>:<span className="attachment-preview-placeholder"><Icon size={21}/>{lt(video?'预览视频':'预览图片')}</span>}
  {video&&<span className="attachment-preview-play"><Play size={17}/></span>}
 </button>;
}
export function Attachments({files,...actions}:{files?:ChannelFile[]}&FileActions){if(!files?.length)return null;return <div className={'message-attachments'+(files.length>1&&files.every(file=>file.image)?' chat-image-grid':'')}>{files.map(file=><div className={'attachment '+(!file.available?'expired':'')} key={file.id} onContextMenu={e=>{e.preventDefault();actions.onContext(file,e)}}>{(file.image||isVideoAttachment(file))&&(file.available||file.previewLocal)?<AttachmentThumbnail key={file.url} file={file} onPreview={()=>actions.onPreview(file)}/>:<FileText size={25}/>}<div><strong>{file.name}</strong><small>{fileSize(file.size)} · {!file.available?(file.removedReason==='recalled'?lt("已撤回"):file.removedReason==='deleted'?lt("已删除"):lt("已过期 / 不可用")):file.archived?lt('原件在独立存储'):file.senderSource?lt('原件在发送者电脑'):file.permanent?lt("永久保存"):lt("保存至 ")+new Date(file.expires!).toLocaleDateString(uiLocale())}</small></div><DownloadAttachment file={file}/><button className="icon-btn" aria-label={lt("文件操作 ")+file.name} onClick={e=>actions.onContext(file,e)}><MoreHorizontal size={17}/></button></div>)}</div>}
type FolderCrumb={id:string,name:string};
type FileFolder=FolderCrumb&{count:number,created:number,createdBy?:string|null};
type FileListing={files:ChannelFile[],next:string|null,folders?:FileFolder[],trail?:FolderCrumb[],totals?:{count:number,bytes:number},canMove?:boolean,storage?:ChannelStorageStatus};
const fileDragType='application/x-tongpin-file';

export function FileBrowser({room,rooms,group,self,localFiles,onPreview,onDelete,onRetention}:{room?:string,group?:string,self?:string,rooms:{id:string,name:string,owner?:string}[],localFiles?:boolean,onPreview:FileActions['onPreview'],onDelete:(file:ChannelFile,recall?:boolean)=>Promise<void>,onRetention:(file:ChannelFile)=>Promise<void>}){
 const [selected,setSelected]=useState(room||''),[folder,setFolder]=useState(''),[query,setQuery]=useState('');
 const [listing,setListing]=useState<FileListing|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [creating,setCreating]=useState(false),[name,setName]=useState(''),[saving,setSaving]=useState(false);
 const [upload,setUpload]=useState<{name:string,percent:number}|null>(null),[feedback,setFeedback]=useState(''),[actionError,setActionError]=useState('');
 const [confirmDelete,setConfirmDelete]=useState<ChannelFile|null>(null),[moving,setMoving]=useState<ChannelFile|null>(null),[destination,setDestination]=useState(''),[destinationList,setDestinationList]=useState<FileListing|null>(null);
 const [dragged,setDragged]=useState<ChannelFile|null>(null),[dropTarget,setDropTarget]=useState<string|null>(null);
 const requestId=useRef(0),fileInput=useRef<HTMLInputElement>(null),transfer=useRef<AbortController|null>(null);
 const mayStorage=!!self&&rooms.some(channel=>channel.id===selected&&channel.owner===self);
 const scoped=!!selected&&listing?.folders!==undefined,busy=saving||!!upload;
 const location=()=>new URLSearchParams(selected?{room:selected,group:group||'',folder}:{});
 const files=listing?.files.filter(file=>!profileFile(file.name))||[];
 const folders=listing?.folders||[];
 const dates=new Intl.DateTimeFormat(uiLocale(),{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 function reset(){
  requestId.current++;setListing(null);setQuery('');setLoading(true);setError('');setActionError('');setFeedback('');setCreating(false);setName('');setConfirmDelete(null);setMoving(null);
 }
 function openFolder(id:string){if(busy||folder===id)return;reset();setFolder(id)}
 async function refresh(older=false){
  const attempt=++requestId.current,params=location();params.set('q',query);
  if(older&&listing?.next)params.set('cursor',listing.next);
  setLoading(true);
  try{
   const value:FileListing=await fileApi('files/list?'+params);
   if(attempt!==requestId.current)return;
   setListing(old=>older&&old?{...old,next:value.next,files:[...old.files,...value.files.filter(file=>!old.files.some(item=>item.id===file.id))]}:value);
   setError('');
  }catch(e){if(attempt===requestId.current)setError((e as Error).message)}
  finally{if(attempt===requestId.current)setLoading(false)}
 }
 useEffect(()=>{void refresh();return()=>{requestId.current++}},[selected,folder,query,group]);
 useEffect(()=>{
  if(!moving)return;
  let active=true;setDestinationList(null);setActionError('');
  const params=new URLSearchParams({room:moving.room_id,group:moving.group_id||group||'',folder:destination});
  void fileApi('files/list?'+params).then(value=>{if(active)setDestinationList(value)}).catch(e=>{if(active)setActionError(e.message)});
  return()=>{active=false};
 },[moving,destination,group]);
 useEffect(()=>()=>{const controller=transfer.current;transfer.current=null;controller?.abort()},[]);
 useEffect(()=>{
  const update=(e:Event)=>{
   const changed=(e as CustomEvent<ChannelFile>).detail;
   setListing(old=>{
    const existing=old?.files.find(file=>file.id===changed.id);
    if(!old||!existing)return old;
    if(changed.available)return {...old,files:old.files.map(file=>file.id===changed.id?{...file,...changed}:file)};
    const totals=old.totals&&{count:Math.max(0,old.totals.count-1),bytes:Math.max(0,old.totals.bytes-existing.size)};
    return {...old,totals,files:old.files.filter(file=>file.id!==changed.id)};
   });
  };
  window.addEventListener('tongpin-file-update',update);return()=>window.removeEventListener('tongpin-file-update',update);
 },[]);
 function createHere(){setMoving(null);setConfirmDelete(null);setName('');setActionError('');setCreating(true)}
 async function move(file:ChannelFile,target:string){
  if(busy||target===(file.folder_id||''))return;
  setSaving(true);setActionError('');setFeedback('');
  try{
   await fileApi('files/move',{id:file.id,from:file.folder_id||'',folder:target});
   setMoving(null);setFeedback(lt('已移动「{0}」',file.name));await refresh();
  }catch(e){setActionError((e as Error).message)}
  finally{setSaving(false)}
 }
 async function remove(file:ChannelFile){
  setSaving(true);setActionError('');setFeedback('');
  try{await onDelete(file);setConfirmDelete(null);await refresh()}
  catch(e){setActionError((e as Error).message)}
  finally{setSaving(false)}
 }
 const openLocal=(id:string,file?:ChannelFile)=>window.tongpin?.attachmentStorage?.({action:'open',room:id,file:file?.id});
 const localAction=(id:string,file?:ChannelFile):MenuItem=>({label:lt('打开本地文件夹位置'),icon:<FolderOpen size={16}/>,action:()=>openLocal(id,file),disabled:!localFiles||!window.tongpin?.attachmentStorage||!id});
 function folderMenu(event:MouseEvent,item?:FileFolder){
  openContextMenu(event,[
   ...(item?[{label:lt('打开文件夹'),icon:<Folder size={16}/>,disabled:busy,action:()=>openFolder(item.id)}]:[]),
   {label:lt('新建文件夹'),icon:<FolderPlus size={16}/>,disabled:busy||!scoped,action:()=>{if(item)openFolder(item.id);createHere()}},
   ...(!item?[{label:lt('上传文件'),icon:<Upload size={16}/>,disabled:busy||!scoped,action:()=>fileInput.current?.click()}]:[]),
   {...localAction(selected),separator:true},
  ],item?.name||lt('本服务器文件'));
 }
 function fileMenu(file:ChannelFile,event:MouseEvent){
  const manage=file.available&&file.canManage&&!busy,moveable=manage&&!!listing?.canMove;
  const rect=event.currentTarget.getBoundingClientRect(),keyboard=event.type==='click'&&event.detail===0;
  openContextMenu({preventDefault:()=>event.preventDefault(),stopPropagation:()=>event.stopPropagation(),clientX:keyboard?rect.right:event.clientX,clientY:keyboard?rect.bottom:event.clientY},[
   {label:lt('移动到文件夹'),icon:<FolderInput size={16}/>,disabled:!moveable,action:()=>{setCreating(false);setConfirmDelete(null);setDestination(file.folder_id||'');setMoving(file)}},
   localAction(file.room_id,file),
   ...(window.__tongpinChrome?[{label:lt('打开文件位置'),icon:<FolderOpen size={16}/>,action:()=>{attachmentDesktop('reveal',{id:file.id,own:file.user_id===self?'yes':'no'})}}]:[]),
   {label:lt(file.permanent?'改为七天保存':'转为永久保存'),icon:<Clock size={16}/>,disabled:!manage||file.relay||file.senderSource,separator:true,action:()=>onRetention(file)},
   ...(file.canRecall&&Date.now()<Number(file.recallUntil)?[{label:lt('撤回文件（三分钟内）'),icon:<Clock size={16}/>,disabled:busy,action:()=>onDelete(file,true)}]:[]),
   {label:lt('删除文件'),icon:<Trash2 size={16}/>,danger:true,disabled:!manage,action:()=>{setMoving(null);setCreating(false);setActionError('');setConfirmDelete(file)}},
  ],file.name);
 }
 function dropEvents(target:string){
  return {
   onDragOver:(event:DragEvent)=>{if(!busy&&dragged&&dragged.folder_id!==target&&event.dataTransfer.types.includes(fileDragType)){event.preventDefault();event.dataTransfer.dropEffect='move';setDropTarget(target)}},
   onDragLeave:(event:DragEvent)=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDropTarget(null)},
   onDrop:(event:DragEvent)=>{if(!dragged||event.dataTransfer.getData(fileDragType)!==dragged.id)return;event.preventDefault();setDragged(null);setDropTarget(null);void move(dragged,target)},
  };
 }
 async function createFolder(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||!scoped||!name.trim())return;
  setSaving(true);setActionError('');
  try{
   const value=await fileApi('files/folder?'+location(),{name});
   reset();setFolder(value.folder.id);
  }catch(e){setActionError((e as Error).message)}
  finally{setSaving(false)}
 }
 async function uploadFiles(chosen:FileList|null){
  const items=Array.from(chosen||[]);
  if(fileInput.current)fileInput.current.value='';
  if(!scoped||!items.length||transfer.current||saving)return;
  const controller=new AbortController();transfer.current=controller;
  let finished=0;setActionError('');setFeedback('');
  try{
   for(const file of items){
    if(controller.signal.aborted)break;
    setUpload({name:file.name,percent:0});
    await uploadFile(selected,file,percent=>setUpload({name:file.name,percent}),controller.signal,group,folder);
    finished++;
   }
  }catch(e){if((e as Error).name!=='AbortError')setActionError((e as Error).message)}
  finally{
   if(transfer.current===controller){
    transfer.current=null;setUpload(null);
    if(finished){setFeedback(lt('已上传 {0} 个文件',finished));void refresh()}
   }
  }
 }
 return <>
  <span className="modal-symbol mint"><FolderOpen size={25}/></span><h2 id="modal-title">{lt('本服务器文件')}</h2>
  <p>{lt('右键管理文件，或按住文件拖到目标文件夹。普通文件默认保存七天。')}</p>
  <div className="file-filters">
   {group===undefined&&<select aria-label={lt('文件所属频道')} value={selected} disabled={busy} onChange={event=>{if(event.target.value!==selected){reset();setSelected(event.target.value);setFolder('')}}}>
    <option value="">{lt('我加入的全部频道')}</option>{rooms.map(value=><option key={value.id} value={value.id}>{value.name}</option>)}
   </select>}
   <input aria-label={lt('搜索文件')} placeholder={lt('搜索文件名')} value={query} disabled={busy} onChange={event=>setQuery(event.target.value)}/>
  </div>
  {listing?.storage&&<><FileQuotaBar usage={listing.storage.usage}/>
   {listing.storage.low&&<DiskSpaceWarning/>}
   {listing.storage.origin==='sender'&&<small className="file-source-note">{lt('原件保存在发送者电脑，待对方上线后可下载。')}</small>}
   {mayStorage&&<details className="file-storage-details"><summary>{lt('存储设置')}</summary>
    <ChannelStoragePanel key={selected} chooseDirectory={window.tongpin?.storageChoose?()=>window.tongpin!.storageChoose():undefined} load={()=>fileApi('room/storage?'+new URLSearchParams({room:selected}))} save={async values=>{
     const updated=await fileApi('room/storage',{room:selected,...values});void refresh();return updated;
    }}/>
   </details>}
  </>}
  {(scoped||folder)&&<nav className="file-folder-path" aria-label={lt('文件夹路径')}>
   <button type="button" className={dropTarget===''?'is-file-drop':''} disabled={busy||!folder} aria-current={!folder?'page':undefined} onClick={()=>openFolder('')} {...dropEvents('')}><FolderOpen size={15}/>{lt('根目录')}</button>
   {listing?.trail?.map(item=><span key={item.id}><ChevronRight size={13}/><button type="button" className={dropTarget===item.id?'is-file-drop':''} disabled={busy||item.id===folder} aria-current={item.id===folder?'page':undefined} onClick={()=>openFolder(item.id)} {...dropEvents(item.id)}>{item.name}</button></span>)}
  </nav>}
  {creating&&<form className="file-new-folder" onSubmit={event=>void createFolder(event)}>
   <input autoFocus required maxLength={128} aria-label={lt('文件夹名称')} placeholder={lt('输入文件夹名称')} value={name} disabled={saving} onChange={event=>setName(event.target.value)}/>
   <button type="submit" className="button small" disabled={saving||!name.trim()}>{saving?<LoadingRing size={15}/>:<Plus size={15}/>} {lt('创建')}</button>
   <button type="button" className="icon-btn" aria-label={lt('取消')} disabled={saving} onClick={()=>{setCreating(false);setActionError('')}}><X size={16}/></button>
  </form>}
  {confirmDelete&&<div className="history-clear-confirm" role="group" aria-label={lt('确认删除文件')}><strong>{lt('删除「{0}」？',confirmDelete.name)}</strong><p>{lt('文件删除后，频道成员将无法下载。')}</p><div><button className="button small outline" disabled={busy} onClick={()=>setConfirmDelete(null)}>{lt('取消')}</button><button className="button small danger-button" disabled={busy} onClick={()=>void remove(confirmDelete)}>{lt('确认删除')}</button></div></div>}
  {moving&&<div className="file-move-picker" role="group" aria-label={lt('移动到文件夹')}>
   <header><FolderInput size={18}/><strong>{lt('移动「{0}」',moving.name)}</strong></header>
   <nav className="file-folder-path" aria-label={lt('目标文件夹路径')}>
    <button type="button" disabled={busy||!destination} onClick={()=>setDestination('')}><FolderOpen size={15}/>{lt('根目录')}</button>
    {destinationList?.trail?.map(item=><span key={item.id}><ChevronRight size={13}/><button type="button" disabled={busy||item.id===destination} onClick={()=>setDestination(item.id)}>{item.name}</button></span>)}
   </nav>
   <div className="file-move-folders">{destinationList?.folders?.map(item=><button type="button" className="file-folder-row" key={item.id} disabled={busy} onClick={()=>setDestination(item.id)}><Folder size={17}/><span>{item.name}</span><ChevronRight size={14}/></button>)}{destinationList&&!destinationList.folders?.length&&<small>{lt('此处没有子文件夹')}</small>}</div>
   <footer><button type="button" className="button small outline" disabled={busy} onClick={()=>{setMoving(null);setActionError('')}}>{lt('取消')}</button><button type="button" className="button small" disabled={busy||!destinationList||destination===(moving.folder_id||'')} onClick={()=>void move(moving,destination)}>{lt('移动到这里')}</button></footer>
  </div>}
  {error&&<p role="alert">{lt(error)}</p>}{actionError&&<p role="alert">{lt(actionError)}</p>}
  <div className="file-browser-list file-manager-list" aria-busy={loading} onContextMenu={event=>folderMenu(event)}>
   {folders.length>0&&<section aria-label={lt('文件夹')}><h3>{lt('文件夹')}</h3>{folders.map(item=><button key={item.id} type="button" className={'file-folder-row'+(dropTarget===item.id?' is-file-drop':'')} disabled={busy} onClick={()=>openFolder(item.id)} onContextMenu={event=>folderMenu(event,item)} {...dropEvents(item.id)}>
    <span className="file-folder-icon"><Folder size={22}/></span><span className="file-folder-name"><strong>{item.name}</strong><small>{lt('{0} 个文件',item.count)}</small></span>
    <span className="file-folder-info"><time dateTime={new Date(item.created).toISOString()}>{dates.format(item.created)}</time>{item.createdBy&&<small>{item.createdBy}</small>}</span><ChevronRight size={16}/>
   </button>)}</section>}
   {files.length>0&&<section aria-label={lt('最近上传')}><h3>{lt('最近上传')}</h3>{files.map(file=><div className={'file-manager-entry'+(dragged?.id===file.id?' is-file-dragging':'')} key={file.id} onContextMenu={event=>fileMenu(file,event)}
    draggable={scoped&&!!listing?.canMove&&file.canManage&&file.available&&!busy} onDragStart={event=>{if(!event.currentTarget.draggable){event.preventDefault();return}event.dataTransfer.clearData();event.dataTransfer.effectAllowed='move';event.dataTransfer.setData(fileDragType,file.id);setDragged(file)}} onDragEnd={()=>{setDragged(null);setDropTarget(null)}}>
    <Attachments files={[file]} onPreview={value=>onPreview(value,files)} onContext={fileMenu}/>
    <small className="file-manager-meta">{!selected&&file.room_name&&<span>{file.room_name}</span>}{file.uploadedBy&&<span>{file.uploadedBy}</span>}<time dateTime={new Date(file.created).toISOString()}>{dates.format(file.created)}</time></small>
   </div>)}</section>}
   {!files.length&&!folders.length&&!loading&&!error&&<div className="file-empty"><FolderOpen size={32}/><p>{lt('这里还没有可用文件。')}</p></div>}
   {listing?.next&&<button className="text-button" disabled={loading||busy} onClick={()=>void refresh(true)}>{lt('加载更多文件')}</button>}
   {loading&&<div className="file-loading" role="status"><LoadingRing size={16}/>{lt('正在加载…')}</div>}
  </div>
  {upload&&<div className={'upload-progress'+(upload.percent===100?' saving':'')} role="status">
   <span>{upload.name} · {upload.percent===100?lt('正在保存文件…'):lt('正在上传 · ')+upload.percent+'%'}</span>
   <progress aria-label={lt('文件上传进度')} max={100} value={upload.percent}/>
   <button type="button" aria-label={lt('取消上传')} onClick={()=>transfer.current?.abort()}><X size={15}/></button>
  </div>}
  {feedback&&<small className="file-manager-feedback" role="status">{feedback}</small>}
  <footer className="file-manager-footer">
   <span>{listing?.totals&&<>{lt('共 {0} 个文件',listing.totals.count)}<b>{fileSize(listing.totals.bytes)}</b></>}</span>
   <button type="button" className="icon-btn" aria-label={lt('刷新')} title={lt('刷新')} disabled={busy||loading} onClick={()=>void refresh()}>{loading?<LoadingRing size={16}/>:<RefreshCw size={17}/>}</button>
   {scoped&&<>
    <button type="button" className="button small outline" disabled={busy||creating} onClick={createHere}><FolderPlus size={16}/>{lt('新建文件夹')}</button>
    <button type="button" className="button small" disabled={busy||creating} onClick={()=>fileInput.current?.click()}><Upload size={16}/>{lt('上传文件')}</button>
    <input type="file" multiple hidden ref={fileInput} aria-label={lt('选择要上传的文件')} onChange={event=>void uploadFiles(event.target.files)}/>
   </>}
  </footer>
 </>
}
export function HistoryBrowser({room,rooms,group,onCleared,...actions}:{room?:string,group?:string,rooms:{id:string,name:string}[],onCleared:(value:{room:string,group?:string,through:number})=>void}&FileActions){
 const[selected,setSelected]=useState(room||rooms[0]?.id||''),[query,setQuery]=useState(''),[messages,setMessages]=useState<any[]>([]),[more,setMore]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(false),[canClear,setCanClear]=useState(false),[confirmClear,setConfirmClear]=useState(false),[clearing,setClearing]=useState(false),[notice,setNotice]=useState('');
 const requestId=useRef(0),appliedQuery=useRef(''),cutoffs=useRef(new Map<string,number>());
 async function load(older=false){if(!selected)return;const target=selected,attempt=++requestId.current;setLoading(true);try{const params=new URLSearchParams({room:target,limit:'50',q:older?appliedQuery.current:query,...(group!==undefined?{group}:{}),...(older&&messages.length?{before:String(messages[0].id)}:{})});if(!older)appliedQuery.current=query;const value=await fileApi('room/history?'+params);if(attempt!==requestId.current)return;const visible=value.messages.filter((message:any)=>message.id>(cutoffs.current.get(target)||0));setMessages(old=>older?[...visible,...old]:visible);setMore(value.hasMore);setCanClear(!!value.canClear);setError('')}catch(e){if(attempt===requestId.current)setError((e as Error).message)}finally{if(attempt===requestId.current)setLoading(false)}}
 async function clear(){const target=selected;setClearing(true);setError('');try{const value=await fileApi('room/history/clear',{room:target,group,confirmed:true});onCleared(value.event.data);requestId.current++;setMessages(list=>list.filter(message=>message.id>value.event.data.through));setMore(false);setLoading(false);setConfirmClear(false);setNotice(value.archivePending?lt("频道记录已清空，本地归档暂未更新，请重启频道所在的客户端或服务器后检查。"):lt("本频道聊天记录已清空，频道文件仍保留。"))}catch(e){setError((e as Error).message)}finally{setClearing(false)}}
 useEffect(()=>{setCanClear(false);setConfirmClear(false);setNotice('');void load();return()=>{requestId.current++}},[selected,group]);
 useEffect(()=>{const update=(e:Event)=>{const file=(e as CustomEvent<ChannelFile>).detail;setMessages(old=>old.map(message=>message.data.attachments?{...message,data:{...message.data,attachments:message.data.attachments.map((item:ChannelFile)=>item.id===file.id?file:item)}}:message))};window.addEventListener('tongpin-file-update',update);return()=>window.removeEventListener('tongpin-file-update',update)},[]);
 useEffect(()=>{const update=(event:Event)=>{const value=(event as CustomEvent).detail;setMessages(list=>list.map(message=>message.id===value.id?{...message,data:value.data}:message))};window.addEventListener('tongpin-message-update',update);return()=>window.removeEventListener('tongpin-message-update',update)},[]);
 useEffect(()=>{const cleared=(event:Event)=>{const value=(event as CustomEvent<{room:string,group?:string,through:number}>).detail;if(!value?.room||(value.group||'')!==(group||''))return;const through=Math.max(cutoffs.current.get(value.room)||0,value.through);cutoffs.current.set(value.room,through);if(value.room!==selected)return;requestId.current++;setMessages(old=>old.filter(message=>message.id>through));setMore(false);setLoading(false);setConfirmClear(false)};window.addEventListener('tongpin-history-clear',cleared);return()=>window.removeEventListener('tongpin-history-clear',cleared)},[selected,group]);
 return <><span className="modal-symbol lavender"><Clock size={25}/></span><h2 id="modal-title">{lt("频道聊天记录")}</h2><p>{lt("历史消息持续保存；房主或管理员可清空本频道记录，附件仍按各自的保存期限清理。")}</p><div className="file-filters">{group===undefined&&<select aria-label={lt("历史记录频道")} disabled={clearing} value={selected} onChange={e=>{setSelected(e.target.value);setMessages([])}}>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>}<input aria-label={lt("搜索聊天记录")} disabled={clearing} value={query} placeholder={lt("搜索文字或文件名")} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void load()}}/><button className="button small outline" disabled={clearing} onClick={()=>void load()}><Search size={15}/>{lt("搜索")}</button></div>{canClear&&<div className="history-actions"><button className="text-button danger" disabled={clearing||loading} onClick={()=>{setConfirmClear(true);setNotice('')}}><Trash2 size={15}/>{lt("清空全部聊天记录")}</button></div>}{confirmClear&&<div className="history-clear-confirm" role="group" aria-label={lt("确认清空频道聊天记录")}><strong>{lt("清空「")}{rooms.find(r=>r.id===selected)?.name||lt("本频道")}{lt("」的全部聊天记录？")}</strong><p>{lt("所有成员的聊天与历史记录将同步清空，无法恢复。频道文件仍可在“本服务器文件”查看，不影响正在进行的通话。")}</p><div><button className="button small outline" disabled={clearing} onClick={()=>setConfirmClear(false)}>{lt("取消清空")}</button><button className="button small danger-button" disabled={clearing} onClick={()=>void clear()}>{clearing?lt("正在清空…"):lt("确认清空")}</button></div></div>}{error&&<p role="alert">{lt(error)}</p>}{notice&&<p role="status">{lt(notice)}</p>}<div className="history-list">{more&&<button className="text-button" disabled={loading||clearing} onClick={()=>void load(true)}>{lt("加载更早的记录")}</button>}{messages.filter(m=>!profileMessage(m)).map(m=><article className="history-message" key={m.id}><div><strong>{m.name}</strong><time dateTime={new Date(m.created).toISOString()}>{new Date(m.created).toLocaleString(uiLocale(),{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})}</time></div>{m.data.recalled?<p className="message-recalled">{lt("这条消息已被撤回")}</p>:m.data.text&&<ChatBody text={m.data.text}/>} {!m.data.recalled&&m.data.announcement&&<AnnouncementCitation room={selected} reference={m.data.announcement}/>}<Attachments files={m.data.attachments} {...actions}/></article>)}{!messages.length&&!loading&&<p>{lt("没有找到聊天记录。")}</p>}{loading&&<p>{lt("正在加载…")}</p>}</div></>}

