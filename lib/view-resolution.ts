import {tr as t} from './language.mjs';

export function waitForResolution(video:HTMLVideoElement,quality:string,signal:AbortSignal,timeout=12000,tolerance=0):Promise<{width:number,height:number}>{return new Promise((resolve,reject)=>{
 let frame:number|undefined,done=false;const wanted=Number(quality);const finish=(error?:Error)=>{if(done)return;done=true;clearTimeout(timer);if(frame!==undefined)video.cancelVideoFrameCallback?.(frame);for(const name of ['resize','loadeddata','timeupdate'])video.removeEventListener(name,check);video.removeEventListener('error',failed);video.removeEventListener('ended',failed);signal.removeEventListener('abort',aborted);error?reject(error):resolve({width:video.videoWidth,height:video.videoHeight})};
 const check=()=>{if(video.readyState>=2&&video.videoWidth>0&&video.videoHeight>0&&(!wanted||Math.abs(video.videoHeight-wanted)<=tolerance))finish()};const tick=()=>{check();if(!done)frame=video.requestVideoFrameCallback(tick)};const failed=()=>finish(Error('共享画面已停止或暂时无法解码，请重新连接'));const aborted=()=>finish(new DOMException('已取消分辨率切换','AbortError'));
 const timer=setTimeout(()=>{
  const actual=video.videoWidth?t('，当前实际 {0} × {1}',video.videoWidth,video.videoHeight):'';
  finish(Error(t('暂未收到 {0} 画面{1}。分享端画质或网络可能限制了分辨率。',quality==='original'?t('原片'):quality+'p',actual)));
 },timeout);
 signal.addEventListener('abort',aborted,{once:true});for(const name of ['resize','loadeddata','timeupdate'])video.addEventListener(name,check);video.addEventListener('error',failed);video.addEventListener('ended',failed);if(signal.aborted){aborted();return}check();if(!done&&video.requestVideoFrameCallback)frame=video.requestVideoFrameCallback(tick)
})}
