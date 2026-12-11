import {MANAGED_PLUGIN_STARTUP_MS} from '../../lib/plugin-startup.mjs';

export const robotAuthorizationLost=error=>[401,403,404,410].includes(error?.status);
export async function pollRobot(route,params){
 const response=await fetch(route+'?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(4000)});
 if(!response.ok)throw Object.assign(Error('机器人状态暂时不可用'),{status:response.status});
 return response.json();
}

function workerBootstrap(options={}){
 let developer=!!options.developer;
 const requests=new Map(),handlers=new Map();let sequence=0;
 const call=(method,...args)=>new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{requests.delete(id);reject(Error('插件接口响应超时'))},method==='services.bind'&&options.managedBindTimeout||24000);requests.set(id,{resolve,reject,timer});postMessage({type:'rpc',id,method,args})});
 const api=Object.freeze({version:'tongpin-plugin-api-v1',on(type,handler){if(typeof handler!=='function'||!['start','message','resolveAudio','trackEnd','settingsAction','panelAction'].includes(type))throw Error('事件无效');handlers.set(type,handler)},debug:Object.freeze({log:text=>developer?call('debug.log',text):Promise.resolve({enabled:false})}),files:Object.freeze({send:file=>call('files.send',file),sendImage:file=>call('files.sendImage',file)}),chat:Object.freeze({send:text=>call('chat.send',text),sendFile:file=>call('files.send',file),sendImage:file=>call('files.sendImage',file)}),net:Object.freeze({request:options=>call('net.request',options)}),video:Object.freeze({publish:frame=>call('video.publish',frame),stop:kind=>call('video.stop',kind)}),audio:Object.freeze({enqueue:track=>call('audio.enqueue',track),stop:()=>call('audio.stop'),skip:()=>call('audio.skip'),queue:()=>call('audio.queue')}),storage:Object.freeze({get:key=>call('storage.get',key),set:(key,value)=>call('storage.set',key,value)}),settings:Object.freeze({get:()=>call('settings.get'),save:(values,contextId)=>call('settings.save',values,contextId),publish:view=>call('settings.publish',view)}),connector:Object.freeze({request:(method,data,contextId)=>call('connector.request',method,data,contextId)}),services:Object.freeze({bind:name=>call('services.bind',name),command:(name,messageId)=>call('services.command',name,messageId),status:name=>call('services.status',name)}),assets:Object.freeze({read:name=>call('assets.read',name)}),context:()=>call('context')});
 const log=(...values)=>{if(!developer)return;const text=values.slice(0,10).map(v=>typeof v==='string'?v:v instanceof Error?v.message:Object.prototype.toString.call(v)).join(' ').slice(0,1000);void call('debug.log',text).catch(()=>{})};Object.defineProperty(self,'console',{value:Object.freeze({log,info:log,warn:log,error:log,debug:log}),writable:false});addEventListener('unhandledrejection',e=>log(e.reason instanceof Error?e.reason.message:String(e.reason)));
 Object.defineProperty(self,'tongpin',{value:api,writable:false,configurable:false});
 addEventListener('message',async e=>{const m=e.data;if(m?.type==='debugMode'){developer=!!m.enabled;return}if(m?.type==='result'){const item=requests.get(m.id);if(item){clearTimeout(item.timer);requests.delete(m.id);m.error?item.reject(Error(m.error)):item.resolve(m.value)}return}if(m?.type==='event'){try{const fn=handlers.get(m.event.type),value=fn?await fn(m.event.data):null;postMessage({type:'done',id:m.event.id,value:value??null})}catch(error){postMessage({type:'done',id:m.event.id,error:String(error?.stack||error?.message||error).slice(0,1500)})}}});
 setInterval(()=>postMessage({type:'beat'}),1000);
}
export async function createPlugin(ticket){
 const rpc=async(method,...args)=>{
  const r=await fetch('/robot-plugin-rpc?'+new URLSearchParams({ticket}),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,args}),...(['heartbeat','complete','crash'].includes(method)?{signal:AbortSignal.timeout(4000)}:{})});
  if(!r.ok){const data=await r.json().catch(()=>null);throw Object.assign(Error(data?.error||'插件调用失败'),{status:r.status})}
  return r.json();
 };
 const pack=await pollRobot('/robot-plugin-package',{ticket}),frame=document.createElement('iframe');frame.sandbox='allow-scripts';frame.hidden=true;frame.src='/robot-plugin-frame';let closed=false,ready=false,cursor=0,beat=performance.now(),reportedAt=-Infinity,waitingSince=0,busy=false;
 const close=()=>{if(closed)return;closed=true;window.removeEventListener('message',receive);frame.remove()};
 const fatal=message=>{close();void rpc('crash',String(message).slice(0,300)).catch(()=>{})};
 function heartbeat(){
  beat=performance.now();waitingSince=0;
  if(pack.managedStartup&&beat-reportedAt>=3500){reportedAt=beat;void rpc('heartbeat').catch(error=>{if(robotAuthorizationLost(error))close()})}
 }
 async function complete(m){
  // Completing an existing event is idempotent. Its handler and API calls are never replayed here.
  for(let attempt=0;attempt<3&&!closed;attempt++){
   try{await rpc('complete',m.id,m.value,m.error);return}catch(error){if(robotAuthorizationLost(error)){close();return}}
   if(attempt<2)await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
  }
 }
 async function receive(e){if(closed||e.source!==frame.contentWindow)return;const m=e.data;if(m?.type==='frameReady'){frame.contentWindow.postMessage({type:'init',code:'('+workerBootstrap.toString()+')('+JSON.stringify({developer:!!pack.developer,managedBindTimeout:pack.managedStartup?MANAGED_PLUGIN_STARTUP_MS:0})+');\n'+pack.code+'\n;postMessage({type:"ready"});'},'*');return}if(m?.type==='beat'){heartbeat();return}if(m?.type==='ready'){ready=true;heartbeat();return}if(m?.type==='fatal'){fatal(m.error);return}
  if(m?.type==='rpc'){try{if(JSON.stringify(m).length>40000)throw Error('插件请求过大');const value=await rpc(m.method,...(m.args||[]));if(!closed)frame.contentWindow.postMessage({type:'result',id:m.id,value},'*')}catch(error){if(!closed)frame.contentWindow.postMessage({type:'result',id:m.id,error:error.message},'*')}}
  if(m?.type==='done')await complete(m);
 }
 window.addEventListener('message',receive);document.body.append(frame);
 return{close,async tick(){
  if(closed||busy)return;
  const now=performance.now();
  if(now-beat>16000){waitingSince||=now;if(now-waitingSince>2500)fatal('插件无响应或代码循环，已停止该实例');return}
  if(!ready)return;
  busy=true;
  try{
   const data=await pollRobot('/robot-plugin-state',{ticket,after:String(cursor)});
   if(closed)return;
   frame.contentWindow.postMessage({type:'debugMode',enabled:!!data.developer},'*');
   for(const event of data.events){if(event.seq>cursor){frame.contentWindow.postMessage({type:'event',event},'*');cursor=event.seq}}
  }finally{busy=false}
 }};
}
