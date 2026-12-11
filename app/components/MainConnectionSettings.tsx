'use client';
import {tr as lt,getLanguage as uiLocale} from "../../lib/language.mjs";

import {useEffect,useState} from 'react';
export function MainConnectionSettings({onMessage}:{onMessage:(message:string)=>void}){
 const[info,setInfo]=useState<any>(null),[code,setCode]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const refresh=()=>{if((window.tongpin as any)?.mainConnectionInfo)void (window.tongpin as any).mainConnectionInfo().then(setInfo).catch(()=>{})};refresh();window.addEventListener('tongpin-main-changed',refresh);return()=>window.removeEventListener('tongpin-main-changed',refresh)},[]);
 async function connect(value:string){setBusy(true);try{const result=await (window.tongpin as any).mainConnect({code:value});setInfo(result);setCode('');window.dispatchEvent(new Event('tongpin-main-changed'));onMessage(result.notice)}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 if(!info)return null;
 if(info.managed)return <section className="update-settings" aria-label={lt("主服务连接")}><strong>{lt("主服务 · 好友与更新")}</strong><p>{lt('在线账号已自动配置好友和更新')}</p><fieldset className="managed-service-fields" disabled><label>{lt('主服务连接码')}<input value={info.source||''} placeholder={lt('由在线账号提供')} readOnly/></label><button type="button" className="button full outline">{lt('保存好友与更新入口')}</button></fieldset></section>;
 return <section className="update-settings" aria-label={lt("主服务连接")}><strong>{lt("主服务 · 好友与更新")}</strong><p>{info.source?lt("已保存共同入口：")+info.source:lt("粘贴 Windows 服务端生成的 TM1- 主服务连接码，一次设置好友联络与版本更新。")}</p><p>{lt("朋友需要连接同一台主服务并互相确认好友。主服务保持运行时，才能发现好友最新房间；通话仍优先 P2P。")}</p>{info.candidate&&<button className="button full outline" disabled={busy} onClick={()=>void connect('current')}>{lt("使用当前服务器的主服务")}</button>}<p>{lt('连接主服务后，登录邮箱会提供给该服务器管理员。')}</p><label>{lt("主服务连接码")}<input aria-label={lt("主服务连接码")} placeholder="TM1-…" value={code} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label><button className="button full outline" disabled={busy||!code.trim()} onClick={()=>void connect(code.trim())}>{busy?lt("正在连接…"):lt("保存好友与更新入口")}</button><small>{lt("更新会自动检查并提醒。确认安装后校验并替换客户端，重新打开时保留个人资料。")}</small></section>
}
