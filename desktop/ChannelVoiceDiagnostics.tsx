import {Activity,Check,CircleAlert,Wifi} from 'lucide-react';
import {LoadingRing} from '../app/components/LoadingRing';
import {useEffect,useRef,useState} from 'react';
import {getLanguage,tr as t} from '../lib/language.mjs';

type VoicePath={reachable:boolean,reason?:string,sent?:number,received?:number,ms?:number|null,jitterMs?:number|null};
type CheckResult={name:string,endpoint:string,stages:{name:string,ok:boolean,message:string,ms:number}[],voice?:{udpPort:number,udp:VoicePath,tcp:VoicePath}};
type Result={checks:CheckResult[],routes?:Record<'udp'|'mixed'|'tcp',number>,message:string};
const steady=(path:VoicePath)=>path.reachable&&!!path.sent&&path.sent===path.received&&(path.jitterMs??0)<=30;

function VoicePathResult({path,port}:{path:VoicePath,port?:number}){
 const udp=port!==undefined;
 const loss=path.sent?(path.sent-(path.received??0))/path.sent:null;
 const label=udp?t('UDP {0}',port):t('TCP 语音回退');
 const good=steady(path);
 const status=!path.reachable?(path.reason==='listener'?t('本机 UDP 未监听'):path.reason==='dns'?t('入口域名无法解析'):t('未收到回包')):
  good?t('回包稳定'):path.received?t('有丢包或抖动'):t('握手成功，语音帧未返回');
 return <div className={'channel-voice-path '+(good?'is-good':'is-warning')}>
  {good?<Check size={15} aria-hidden="true"/>:<CircleAlert size={15} aria-hidden="true"/>}
  <div><strong>{label}</strong><span>{status}</span>
   {loss!==null&&<small>{t('收到 {0}/{1} 帧 · 丢失 {2}',path.received??0,path.sent,new Intl.NumberFormat(getLanguage(),{style:'percent',maximumFractionDigits:1}).format(loss))}
    {path.ms!=null&&<> · {t('往返 {0} ms',path.ms)}</>}
    {path.jitterMs!=null&&<> · {t('抖动 {0} ms',path.jitterMs)}</>}
   </small>}
  </div>
 </div>;
}

export function ChannelVoiceDiagnostics({room,onError}:{room:string,onError:(message:string)=>void}){
 const [running,setRunning]=useState(false),[result,setResult]=useState<Result|null>(null);
 const active=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 async function run(){
  if(active.current)return;
  active.current=true;setRunning(true);setResult(null);
  try{
   const report=await (window.tongpin as any).serverChannelDiagnose({id:room});
   if(mounted.current)setResult(report);
  }catch(error){if(mounted.current)onError((error as Error).message)}
  finally{active.current=false;if(mounted.current)setRunning(false)}
 }
 const routes=result?.routes;
 return <div className="channel-voice-check" aria-busy={running}>
  <button className="btn" disabled={running} onClick={()=>void run()}>
   {running?<LoadingRing size={16}/>:<Activity size={16}/>}
   {t(running?'正在检测端口和语音…':'检测端口与语音')}
  </button>
  {result&&<div className="diagnostics" role="status">
   {result.checks.map(check=><article key={check.name}>
    <strong>{t(check.name)} · {check.endpoint}</strong>
    {check.stages.map(stage=><p key={stage.name} className={stage.ok?'good':'bad'}>{stage.ok?'✓':'×'} {t(stage.name)} · {t(stage.message)} <small>{stage.ms} ms</small></p>)}
    {check.voice&&<div className="channel-voice-paths">
     <VoicePathResult path={check.voice.udp} port={check.voice.udpPort}/>
     <VoicePathResult path={check.voice.tcp}/>
     {!check.voice.udp.reachable&&check.voice.tcp.received===check.voice.tcp.sent&&!!check.voice.tcp.sent&&<p className="voice-check-fallback">{t('当前入口的语音可使用 TCP。')}</p>}
    </div>}
   </article>)}
   {routes&&<div className="channel-voice-routes">
    <strong><Wifi size={14}/>{t('在线成员语音线路')}</strong>
    {routes.udp+routes.mixed+routes.tcp>0?<div>
     <span>{t('UDP {0} 人',routes.udp)}</span><span>{t('TCP 补齐 {0} 人',routes.mixed)}</span><span>{t('TCP {0} 人',routes.tcp)}</span>
    </div>:<small>{t('暂无成员通过服务器语音线路通话')}</small>}
   </div>}
   <small>{t(result.message)}</small>
   {routes&&<small className="channel-voice-scope">{t('语音测试使用独立测试帧。成员麦克风、扬声器和各自的网络质量需在客户端确认。')}</small>}
  </div>}
 </div>;
}
