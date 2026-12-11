import {mountAdmin} from './admin-entry';
import {FileManager} from '../linux/FileManager';
import {RemoteSettings} from './TerminalPanelSettings';
import {tr as t} from '../lib/language.mjs';

const keyName = 'tongpin-windows-manager';
const remote = location.protocol==='https:';
const fragment = location.hash.slice(1);
let key = /^[A-Za-z0-9_-]{43}$/.test(fragment) ? fragment : sessionStorage.getItem(keyName) || '';
if(fragment)history.replaceState(null,'',location.pathname);
const headers = () => ({Authorization:`Bearer ${key}`});
const state = document.getElementById('root')!;
function showLinkPrompt(message: string) {
 state.className='terminal-locked';
 const section=document.createElement('section'),heading=document.createElement('h1'),copy=document.createElement('p');
 section.className='card';
 heading.textContent=t(remote?'服务器远程管理':'本机服务器管理');
 copy.textContent=message;
 section.appendChild(heading);
 section.appendChild(copy);
 if(remote){
  const form=document.createElement('form'),label=document.createElement('label'),input=document.createElement('input'),button=document.createElement('button');
  form.className='terminal-login';
  label.className='field';
  label.textContent=t('管理密码');
  input.type='password';
  input.required=true;
  input.maxLength=256;
  input.autocomplete='current-password';
  button.className='btn primary';
  button.textContent=t('登录');
  label.appendChild(input);
  form.appendChild(label);
  form.appendChild(button);
  section.appendChild(form);
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   button.disabled=true;
   try{
    const result=await post<{token:string}>('/panel/api/login',{password:input.value});
    key=result.token;
    input.value='';
    await init();
   }catch(error){copy.textContent=(error as Error).message;button.disabled=false;}
  });
 }
 state.replaceChildren(section);
}
async function request(route: string, init: RequestInit = {}) {
 const response = await fetch(route,{...init,headers:{...headers(),...init.headers}});
 if(!response.ok){
  const value=await response.json().catch(()=>null) as {error?:string}|null;
  throw Error(value?.error||t('管理操作失败'));
 }
 return response;
}
async function post<T=unknown>(route:string, data:unknown):Promise<T> {
 const response=await request(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 return await response.json() as T;
}

async function init() {
 if(!key){showLinkPrompt(t(remote?'请输入在本机管理页设置的密码。':'请打开 run.bat 中显示的完整本机管理链接。'));return;}
 const response=await request('/panel/api/session');
 const {language,methods}=await response.json() as {language:string;methods:string[]};
 sessionStorage.setItem(keyName,key);
 const call=(method:string,...args:unknown[])=>post('/panel/api/rpc',{method,args});
 const nativeMethods=Object.fromEntries(methods.map((method:string)=>[method,(...args:unknown[])=>call(method,...args)]));
 Object.assign(window,{
  __tongpinLanguage:language,tongpinServer:true,tongpinPanelHeaders:headers,
  tongpinServerViews:{files:FileManager,remoteSettings:RemoteSettings},
  tongpin:Object.freeze({
   ...nativeMethods,
   storageChoose:async()=>{
    const path=window.prompt(t('填写服务器上的绝对目录，例如 D:\\同频资料'))?.trim();
    return path?{path}:{canceled:true};
   },
   serverHomeOpen:async()=>{
    window.dispatchEvent(new CustomEvent('tongpin-open-files',{detail:'files'}));
    return {ok:true};
   },
   terminalStop:()=>post('/panel/api/stop',{}),
   ...(remote?{terminalLogout:async()=>{
    await post('/panel/api/logout',{});
    sessionStorage.removeItem(keyName);
    location.reload();
   }}:{}),
   terminalDownload:async(path:string)=>{
    const {url}=await post<{url:string}>('/panel/api/files/ticket',{path});
    const link=document.createElement('a');
    link.href=url;
    link.download='';
    link.click();
   },
   publishRelease:async (file:File,notes:string)=>
    (await request('/panel/api/releases?'+new URLSearchParams({notes}),{method:'POST',body:file})).json(),
   robotsStageService:async(file:File,metadata:unknown)=>
    (await request('/panel/api/plugin-service',{method:'POST',headers:{'X-Tongpin-Service-Package':btoa(JSON.stringify(metadata)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')},body:file})).json(),
   robotsServiceDownload:async(id:string)=>(await request('/panel/api/plugin-service?'+new URLSearchParams({id}))).blob()
  })
 });
 state.className='';
 state.replaceChildren();
 mountAdmin();
}

void init().catch(error=>{
 sessionStorage.removeItem(keyName);
 key='';
 showLinkPrompt(error.message);
});
