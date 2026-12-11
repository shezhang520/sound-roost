import {localWatchAsset} from './watch-preload.mjs';
// A silent, disposable decoder. It never receives room controls or the main
// media element, and it cannot change the shared timeline.
/** @param {{url:string,kind:string}} source @param {any} options */
export function watchFramePreview(source,{onFrame,onBusy=()=>{},canLoad=()=>true,origin=location.origin}){
 let video=null,hls=null,opening=null,closed=false,active=false,pending=null,sequence=0,timer,bytes=0;const cache=new Map();
 const url=localWatchAsset(source.url,origin);
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 async function wait(check,id){const end=Date.now()+8000;for(;;){if(closed||id!==sequence||!canLoad()||Date.now()>end)throw Error('preview cancelled');if(check())return;await sleep(40)}}
 function dispose(){hls?.destroy();hls=null;if(video){video.pause();video.removeAttribute('src');video.load();video=null}opening=null}
 function suspend(){sequence++;pending=null;clearTimeout(timer);dispose();onBusy(false)}
 async function open(){if(video)return video;if(opening)return opening;opening=(async()=>{
  const v=document.createElement('video');v.muted=true;v.defaultMuted=true;v.volume=0;v.preload='metadata';v.playsInline=true;video=v;
  if(source.kind==='hls'){const {default:Hls}=await import('hls.js');if(closed||video!==v)throw Error('preview closed');if(Hls.isSupported()){
   hls=new Hls({enableWorker:true,autoStartLoad:false,maxBufferLength:2,maxMaxBufferLength:4,maxBufferSize:4*1024*1024,backBufferLength:0,lowLatencyMode:false,xhrSetup(xhr,address){if(!localWatchAsset(address,origin))throw Error('preview source invalid');xhr.setRequestHeader('X-Tongpin-Preview','1')}});
   hls.loadSource(url);hls.attachMedia(v);
  }else if(v.canPlayType('application/vnd.apple.mpegurl'))v.src=url;else throw Error('preview unsupported');
  }else v.src=url;
  return v;
 })();return opening}
 async function pump(){if(active||pending===null||closed)return;active=true;onBusy(true);
  try{while(pending!==null&&!closed){const target=pending,id=sequence;pending=null;if(!url||!canLoad())break;
    try{const v=await open();hls?.startLoad(target);await wait(()=>v.readyState>=1,id);const at=Math.max(0,Math.min(target,Number.isFinite(v.duration)?v.duration-.05:target));v.currentTime=at;
     await wait(()=>!v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-at)<.3,id);if(id!==sequence||closed)continue;
     const canvas=document.createElement('canvas');canvas.width=240;canvas.height=135;const context=canvas.getContext('2d'),scale=Math.min(240/v.videoWidth,135/v.videoHeight),width=v.videoWidth*scale,height=v.videoHeight*scale;context.fillStyle='#080d0a';context.fillRect(0,0,240,135);context.drawImage(v,(240-width)/2,(135-height)/2,width,height);const data=canvas.toDataURL('image/webp',.7);canvas.width=0;canvas.height=0;
     if(data.length<=128*1024){cache.set(target,data);bytes+=data.length;while(cache.size>48||bytes>3*1024*1024){const k=cache.keys().next().value;bytes-=cache.get(k).length;cache.delete(k)}}onFrame({time:target,image:data});
    }catch{if(!canLoad())dispose();if(id===sequence&&!closed)onFrame({time:target,image:''})}finally{hls?.stopLoad()}
   }
  }finally{active=false;onBusy(false);if(pending!==null&&!closed)void pump()}
 }
 return{suspend,request(time){if(closed)return;if(time===null){suspend();return}clearTimeout(timer);const id=++sequence;hls?.stopLoad();const target=Math.max(0,Math.floor(time));const image=cache.get(target);if(image){cache.delete(target);cache.set(target,image);pending=null;onFrame({time:target,image});return}onFrame({time:target,image:''});timer=setTimeout(()=>{if(!closed&&sequence===id){pending=target;void pump()}},160)},close(){closed=true;suspend();cache.clear();bytes=0}};
}
