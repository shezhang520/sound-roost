export type ScreenSurface = 'monitor' | 'window';
export type DesktopScreen = {id:string;title:string;application?:string;program?:string;icon?:string;surface:ScreenSurface;width:number;height:number;minimized?:boolean};
export type ScreenCapture = {stream:MediaStream;surface:ScreenSurface;label:string;title:string;audio:boolean;quality:string;setQuality:(height:string)=>void;setFrameRate?:(rate:number)=>void;frameHeight?:()=>number};
export type ScreenPickerOptions = {
  title:string;surfaces:ScreenSurface[];initial:ScreenSurface;audio:boolean;
  quality:string;allowQuality?:boolean;adaptiveQuality?:boolean;signal?:AbortSignal;frameRate?:number;
};
export type ChooseScreen = (options:ScreenPickerOptions)=>Promise<ScreenCapture>;

function webview(){return (window as any).chrome?.webview;}
function generator(){return (window as any).MediaStreamTrackGenerator;}
export function hasTongpinScreenPicker(){
  return typeof window!=='undefined'&&(window as any).__tongpinScreenCapture===true&&!!webview()&&typeof generator()==='function'&&typeof VideoFrame==='function';
}
export const pickerCanceled=()=>new DOMException('已取消选择','AbortError');

function send(id:string,action:string,value:object={}){
  webview()?.postMessage({type:'tongpin-screen',id,action,...value});
}
function call<T>(id:string,action:string,value:object,signal?:AbortSignal) {
  return new Promise<T>((resolve,reject)=>{
    if(signal?.aborted){reject(pickerCanceled());return;}
    const host=webview(),request=crypto.randomUUID();
    if(!host){reject(Error('声栖共享组件不可用'));return;}
    function cleanup(){clearTimeout(timeout);host.removeEventListener('message',onMessage);signal?.removeEventListener('abort',abort);}
    function abort(){cleanup();reject(pickerCanceled());}
    function onMessage(event:MessageEvent){
      const reply=event.data;
      if(reply?.type!=='tongpin-screen-reply'||reply.request!==request)return;
      cleanup();
      if(reply.ok)resolve(reply.value);
      else reject(Error(reply.error||'无法连接声栖共享组件'));
    }
    const timeout=setTimeout(()=>{cleanup();reject(Error('共享组件响应超时'));},7000);
    signal?.addEventListener('abort',abort,{once:true});
    host.addEventListener('message',onMessage);
    send(id,action,{request,...value});
  });
}
export const listDesktopScreens=(picker:string,signal:AbortSignal)=>call<{sources:DesktopScreen[]}>(picker,'list',{},signal);
export const getDesktopScreenDetails=(picker:string,source:string,signal:AbortSignal)=>call<{source:DesktopScreen}>(picker,'details',{source},signal);
export const getDesktopThumbnail=(picker:string,source:string,signal:AbortSignal)=>call<{image?:string}>(picker,'thumbnail',{source},signal);
export const cancelDesktopPicker=(picker:string)=>send(picker,'cancel');

type FrameInfo={width:number;height:number;timestamp:number};
export async function startDesktopScreen(picker:string,source:DesktopScreen,audio:boolean,quality:string,signal:AbortSignal,adaptiveQuality=false,frameRate=30):Promise<ScreenCapture>{
  const host=webview(),id=crypto.randomUUID();
  const Track=generator();
  const track:MediaStreamTrack&{writable:WritableStream<VideoFrame>}=new Track({kind:'video'});
  const writer=track.writable.getWriter(),stopTrack=track.stop.bind(track);
  let buffer:ArrayBuffer|undefined,waiting:FrameInfo|undefined,stopped=false,processing=false;
  let lastTimestamp=-1;
  let frameHeight=0;
  let complete!:()=>void,fail!:(error:Error)=>void;
  const firstFrame=new Promise<void>((resolve,reject)=>{complete=resolve;fail=reject;});
  void firstFrame.catch(()=>{});
  const timeout=setTimeout(()=>{fail(Error('未收到所选窗口或屏幕的画面'));stop(false);},8500);

  function stop(notify:boolean){
    if(stopped)return;
    stopped=true;clearTimeout(timeout);
    signal.removeEventListener('abort',abort);
    host.removeEventListener('message',onMessage);host.removeEventListener('sharedbufferreceived',onBuffer);
    send(id,'stop');
    if(buffer){try{host.releaseBuffer(buffer);}catch{}}
    buffer=undefined;waiting=undefined;
    stopTrack();
    void writer.abort().catch(()=>{});
    if(notify)track.dispatchEvent(new Event('ended'));
  }
  function abort(){fail(pickerCanceled());stop(false);}
  async function frame(value:FrameInfo){
    if(!buffer){waiting=value;return;}
    if(processing||stopped)return;
    processing=true;
    let video:VideoFrame|undefined;
    try{
      const {width,height,timestamp}=value;
      if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||width*height*4>buffer.byteLength)throw Error('收到的共享画面尺寸异常');
      lastTimestamp=Math.max(lastTimestamp+1,timestamp);
      video=new VideoFrame(new Uint8Array(buffer,0,width*height*4),{format:'BGRX',codedWidth:width,codedHeight:height,timestamp:lastTimestamp});
      await writer.write(video);
      frameHeight=height;
      complete();clearTimeout(timeout);
    }catch(error){if(!stopped){fail(error as Error);stop(true);}}
    finally{video?.close();processing=false;if(!stopped)send(id,'consumed');}
  }
  function onMessage(event:MessageEvent){
    const message=event.data;
    if(message?.id!==id)return;
    if(message.type==='tongpin-screen-frame')void frame(message);
    if(message.type==='tongpin-screen-ended'){fail(Error(message.error||'共享来源已关闭'));stop(true);}
  }
  function onBuffer(event:any){
    if(event.additionalData?.type!=='tongpin-screen-buffer'||event.additionalData.id!==id)return;
    if(buffer||stopped)return;
    buffer=event.getBuffer();
    if(waiting){const next=waiting;waiting=undefined;void frame(next);}
  }
  track.stop=()=>stop(false);
  host.addEventListener('message',onMessage);host.addEventListener('sharedbufferreceived',onBuffer);
  signal.addEventListener('abort',abort,{once:true});
  try{
    const selected=await call<{surface:ScreenSurface;label:string;title:string}>(id,'start',{picker,source:source.id,quality,adaptiveQuality,frameRate},signal);
    if(selected.surface!==source.surface)throw Error('共享范围已发生变化，请重新选择');
    await firstFrame;
    if(stopped)throw pickerCanceled();
    return {stream:new MediaStream([track]),...selected,audio,quality,frameHeight:()=>frameHeight,setFrameRate:frameRate=>{
      if(!stopped&&adaptiveQuality)send(id,'frame-rate',{frameRate});
    },setQuality:height=>{
      if(!stopped&&adaptiveQuality)send(id,'quality',{height});
    }};
  }catch(error){stop(false);throw error;}
}
