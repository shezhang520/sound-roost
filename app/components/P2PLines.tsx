'use client';

import {useEffect,useRef,useState} from 'react';
import {Activity,CheckCircle2,CircleAlert} from 'lucide-react';
import {tr as lt} from '../../lib/language.mjs';
import {LoadingRing} from './LoadingRing';
import {p2pEndpoint,p2pProviders} from '../../lib/p2p-providers.mjs';

export type P2PProvider = keyof typeof p2pProviders;
export type P2PTransport = 'tcp'|'tunnel';
export type P2POrigin = 'host'|'relay';
export type P2PLine = {id:string;name:string;provider:P2PProvider;address:string;port:number;transport:P2PTransport;origin?:P2POrigin;testOnly?:boolean};
export type P2PDraftLine = Omit<P2PLine,'address'|'port'> & {endpoint:string};
export type P2PEntries = {entries:P2PLine[];activeId:string;bridgePort?:number};
export type P2PCheckInput = {lineId:string}|{line:P2PDraftLine};
export type P2PCheckResult = {ok:boolean;reason:''|'missing'|'local'|'unreachable';endpoint?:string;stages:{name:string;ok:boolean;message:string;ms?:number}[]};
type CheckState = {pending?:boolean;result?:P2PCheckResult;error?:string};

export function p2pLineLabel(line:P2PLine) {
  const provider=lt(p2pProviders[line.provider]?.name||'自定义');
  return line.name ? `${line.name} · ${provider}` : `${provider} · ${p2pEndpoint(line)}`;
}

export function useP2PCheck() {
  const [check,setCheck]=useState<CheckState>({});
  const revision=useRef(0);
  useEffect(()=>()=>{revision.current++},[]);
  function clear(){revision.current++;setCheck({})}
  async function test(input:P2PCheckInput){
    const request=++revision.current;
    setCheck({pending:true});
    try{
      const result=await window.tongpin!.p2pCheck(input);
      if(request!==revision.current)return;
      setCheck({result});
      return result;
    }catch(error){if(request===revision.current)setCheck({error:(error as Error).message})}
  }
  return {check,test,clear};
}

export function P2PDiagnostic({check}:{check:CheckState}) {
  if(check.pending)return <p className="p2p-check-state" role="status"><LoadingRing size={16}/>{lt('正在检测公网入口和房主响应…')}</p>;
  if(check.error)return <p role="alert" className="port-error">{lt(check.error)}</p>;
  const result=check.result;
  if(!result)return null;
  const Icon=result.ok?CheckCircle2:CircleAlert;
  const elapsed=result.stages.reduce((sum,stage)=>sum+(stage.ms??0),0);
  const resultText=result.ok?'线路可用':result.reason==='missing'?'没有找到所选线路':result.reason==='local'?'本机入口未启动':'这台电脑未能通过该线路连回声栖';
  return <div className="p2p-diagnostic" data-ok={result.ok} role="status">
    <div className="p2p-check-state"><Icon size={16}/><strong>{lt(resultText)}</strong>{result.ok&&<span>{lt('检测用时 {0} ms',elapsed)}</span>}</div>
    {result.stages.length>0&&<details open={!result.ok?true:undefined}>
      <summary>{result.endpoint||lt('检测详情')}</summary>
      <ul>{result.stages.map(stage=><li key={stage.name}>{lt(stage.name)} · {lt(stage.message)}</li>)}</ul>
    </details>}
  </div>;
}

export function P2PLinePicker({entries,error,lineId,onChange,onConfigure,onTest,disabled=false,check,label='本次使用的 P2P 线路'}:{
  entries:P2PEntries|null;error?:string;lineId:string;onChange:(id:string)=>void;onConfigure:()=>void;
  onTest:()=>void;disabled?:boolean;check:CheckState;label?:string;
}){
  const line=entries?.entries.find(item=>item.id===lineId);
  return <section className="p2p-pick">
    {entries?.entries.length?<label>{lt(label)}<select value={lineId} disabled={disabled||check.pending} onChange={event=>onChange(event.target.value)}>
      {entries.entries.map(item=><option key={item.id} value={item.id}>{p2pLineLabel(item)}</option>)}
    </select></label>:<p role={error?'alert':'status'}>{lt(error||(entries?'还没有保存 P2P 线路。':'正在读取 P2P 线路…'))}</p>}
    {line&&<small className="p2p-picked-endpoint">{p2pEndpoint(line)}</small>}
    <div className="p2p-actions">
      {line&&<button type="button" className="button outline" disabled={disabled||check.pending} onClick={onTest}><Activity size={15}/>{lt('检测线路')}</button>}
      <button type="button" className="text-button" disabled={disabled||check.pending} onClick={onConfigure}>{lt(line?'管理线路':'配置 P2P 线路')}</button>
    </div>
    <P2PDiagnostic check={check}/>
  </section>;
}
