type AttachmentBridge = {
 postMessage(message:unknown):void;
 postMessageWithAdditionalObjects?(message:unknown,objects:File[]):void;
 addEventListener(type:'message',handler:(event:MessageEvent)=>void):void;
 removeEventListener(type:'message',handler:(event:MessageEvent)=>void):void;
};

function bridge():AttachmentBridge|undefined{
 if(typeof window==='undefined'||!window.__tongpinChrome)return;
 return (window as any).chrome?.webview;
}

export function attachmentDesktop(action:string,fields:Record<string,string>={}){
 const native=bridge();
 if(!native)return false;
 native.postMessage({type:'tongpin-chat-attachment',action,...fields});
 return true;
}

export function rememberAttachmentSource(file:File,id:string){
 const native=bridge();
 try{
  native?.postMessageWithAdditionalObjects?.({type:'tongpin-chat-attachment',action:'remember-source',id,
   size:String(file.size),modified:String(file.lastModified)},[file]);
 }catch{} // Clipboard images and generated File objects can lack a native path.
}

export function nativeClipboardImage():Promise<File|null>{
 const native=bridge();
 if(!native)return Promise.resolve(null);
 return new Promise(resolve=>{
  const id=crypto.randomUUID();
  const finish=(file:File|null)=>{
   clearTimeout(timer);native.removeEventListener('message',result);resolve(file);
  };
  const result=(event:MessageEvent)=>{
   const value=event.data;
   if(value?.type!=='tongpin-attachment-clipboard'||value.id!==id)return;
   try{
    if(typeof value.png!=='string'||!value.png)return finish(null);
    const data=Uint8Array.from(atob(value.png),character=>character.charCodeAt(0));
    finish(new File([data],'剪贴板图片.png',{type:'image/png'}));
   }catch{finish(null)}
  };
  const timer=setTimeout(()=>finish(null),3000);
  native.addEventListener('message',result);
  if(!attachmentDesktop('clipboard-image',{id}))finish(null);
 });
}
