import {useEffect,useState,type FormEvent} from 'react';
import {ExternalLink,Globe,ShieldCheck} from 'lucide-react';
import {tr as t} from '../lib/language.mjs';

type Settings={
 enabled:boolean;port:number;externalPort:number;address:string;certificatePath:string;keyPath:string;
 running:boolean;url:string;error:string;configured?:boolean;fingerprint?:string;iceServers?:unknown[];
};
const api=()=>window.tongpin as any;

export function RemoteSettings({onMessage}:{onMessage:(message:string,error?:boolean)=>void}){
 const [current,setCurrent]=useState<Settings|null>(null);
 useEffect(()=>{void api().serverRemoteStatus().then(setCurrent).catch((error:Error)=>onMessage(error.message,true));},[]);
 if(!current)return null;
 return <><LocalPanelSettings onMessage={onMessage}/><MappedForm key={JSON.stringify(current)} current={current} remote onMessage={onMessage} save={async data=>{
  const result=await api().serverRemoteConfigure(data);setCurrent(result);
 }}/></>;
}

function LocalPanelSettings({onMessage}:{onMessage:(message:string,error?:boolean)=>void}){
 const [value,setValue]=useState<{port:number;actualPort:number;restartRequired:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{void api().serverLocalPanelStatus().then(setValue).catch((error:Error)=>onMessage(error.message,true));},[]);
 if(!value)return null;
 return <details className="terminal-local-port"><summary>{t('本机管理端口')} · {value.actualPort}</summary>
  <form key={value.port} onSubmit={event=>{
   event.preventDefault();
   const port=Number(new FormData(event.currentTarget).get('port'));
   setBusy(true);
   void api().serverLocalPanelConfigure({port}).then((result:typeof value)=>{
    setValue(result);
    onMessage(t(result.restartRequired?'已保存。重启服务端后，从命令行打开新的本机链接。':'本机管理设置已保存'));
   }).catch((error:Error)=>onMessage(error.message,true)).finally(()=>setBusy(false));
  }}>
   <label className="field"><span>{t('固定本机管理端口')}</span>
    <input name="port" type="number" min={0} max={65535} defaultValue={value.port} required/>
    <small>{t('填写 0 自动分配。更换端口后在命令行中获取新的链接。')}</small>
   </label>
   <button type="submit" className="btn" disabled={busy}>{t('保存本机端口')}</button>
  </form>
 </details>;
}

function MappedForm({current,remote=false,onMessage,save}:{current:Settings;remote?:boolean;onMessage:(message:string,error?:boolean)=>void;save:(data:Record<string,unknown>)=>Promise<void>}){
 const [enabled,setEnabled]=useState(current.enabled);
 const [busy,setBusy]=useState(false);
 const title=t('远程网页管理');
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=new FormData(event.currentTarget);
  const value=(name:string)=>String(form.get(name)||'').trim();
  setBusy(true);
  try{
   if(remote&&!enabled){await save({enabled:false});onMessage(t('远程管理已关闭'));return;}
   const fields={port:Number(value('port')),externalPort:Number(value('externalPort')),address:value('address'),
    certificatePath:value('certificatePath'),keyPath:value('keyPath')};
   await save(remote?{...fields,enabled,password:String(form.get('password')||'')}:{...fields,iceServers:JSON.parse(value('iceServers')||'[]')});
   onMessage(t(remote?'远程管理设置已应用':'网页版设置已保存。点「保存并运行」开始或更新监听。'));
  }catch(error){onMessage((error as Error).message,true);}
  finally{setBusy(false);}
 }
 return <section className={remote?'terminal-remote':'card terminal-remote'}>
  <header className="card-heading"><span className="section-icon">{remote?<ShieldCheck size={19}/>:<Globe size={19}/>}</span>
   <div><h2>{title}</h2><p>{t(remote?'使用独立的 HTTPS 端口和管理密码，从外网管理此服务端。':'用浏览器登录和开房，网站有自己的数据目录和端口。')}</p></div>
  </header>
  {current.error&&<p className="bad" role="status">{current.error}</p>}
  {current.running&&current.url&&<p className="terminal-panel-url"><a href={current.url} target="_blank" rel="noreferrer">{current.url} <ExternalLink size={14}/></a></p>}
  <form onSubmit={event=>void submit(event)}>
   {remote&&<label className="toggle"><div><strong>{t('启用远程管理')}</strong><small>{t('在路由器或云服务器上单独放行此 TCP 端口。')}</small></div>
    <input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/></label>}
   {(!remote||enabled)&&<>
    <label className="field"><span>{t('公网 IP 或域名')}</span><input name="address" required={remote} defaultValue={current.address} placeholder="voice.example.com"/></label>
    <div className="form-grid">
     <label className="field"><span>{t('本机 TCP 端口')}</span><input name="port" type="number" min={1} max={65535} required defaultValue={current.port}/></label>
     <label className="field"><span>{t('映射外部端口')}</span><input name="externalPort" type="number" min={1} max={65535} required defaultValue={current.externalPort}/></label>
    </div>
    {remote&&<label className="field"><span>{t(current.configured?'新管理密码':'管理密码')}</span>
     <input name="password" type="password" required={!current.configured} minLength={12} maxLength={256} autoComplete="new-password"
      placeholder={t(current.configured?'留空沿用原密码':'至少 12 个字符')}/></label>}
    <details className="terminal-advanced"><summary>{t('HTTPS 证书')}{!remote&&t('与异地语音')}</summary>
     <p>{t('默认使用服务端自签名证书。使用自己的域名时，可以填入正式证书和私钥在服务器上的绝对路径。')}</p>
     <label className="field"><span>{t('PEM 证书路径')}</span><input name="certificatePath" defaultValue={current.certificatePath}/></label>
     <label className="field"><span>{t('PEM 私钥路径')}</span><input name="keyPath" defaultValue={current.keyPath}/></label>
     {current.fingerprint&&<p className="help">SHA-256 <code>{current.fingerprint}</code></p>}
     {!remote&&<label className="field"><span>{t('自建 STUN / TURN（JSON）')}</span>
      <textarea name="iceServers" rows={4} defaultValue={JSON.stringify(current.iceServers??[],null,2)}/></label>}
    </details>
   </>}
   <div className="actions"><button type="submit" className="btn" disabled={busy||remote&&!enabled&&!current.running&&!current.enabled}>
    {t(remote?'保存远程管理':'保存网页版设置')}
   </button>{remote&&typeof api().terminalLogout==='function'&&<button type="button" className="btn" onClick={()=>void api().terminalLogout().catch((error:Error)=>onMessage(error.message,true))}>{t('退出管理登录')}</button>}</div>
  </form>
 </section>;
}
