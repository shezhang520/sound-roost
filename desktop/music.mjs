import {spawn,execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import {existsSync} from 'node:fs';
export class MusicCapture {
 constructor(root,protectedRoot=process.pid,browserPID=()=>0){this.protectedRoot=protectedRoot;this.browserPID=browserPID;this.helper=path.join(root,'ProcessAudio.exe');this.session=null;this.lastError=null;}
 async sources(sharing=false){
  if(!existsSync(this.helper))return {supported:false,sources:[],reason:'音频组件未安装，请使用完整 EXE 版本'};
  return new Promise((resolve,reject)=>execFile(this.helper,[sharing?'--list-share':'--list',String(this.protectedRoot),String(this.browserPID()||0),'v3'],{windowsHide:true,timeout:10000,maxBuffer:1000000,encoding:'utf8'},(error,out)=>{
   if(error){reject(Error('无法读取应用列表，请重新打开软件'));return}try{resolve(JSON.parse(out.replace(/^\uFEFF/,'')))}catch{reject(Error('应用列表读取失败'))}
  }));
 }
 async windowSource({label,surface}){if(surface!=='window'||typeof label!=='string'||!label||label.length>1024)throw Error('请选择单个应用窗口；共享整个屏幕请使用整个屏幕模式');return new Promise((resolve,reject)=>execFile(this.helper,['--window-source',label,String(this.protectedRoot),String(this.browserPID()||0)],{windowsHide:true,timeout:10000,maxBuffer:1000000,encoding:'utf8'},(error,out)=>{if(error){reject(Error('无法识别窗口声音，暂时仅共享画面'));return}try{const value=JSON.parse(out.replace(/^\uFEFF/,''));if(!value.source)throw Error(value.reason);resolve(value.source)}catch(error){reject(error)}}))}
 async inspect(id){
  if(!Number.isSafeInteger(id)||id<=0)throw Error('播放进程无效');
  return new Promise((resolve,reject)=>execFile(this.helper,['--inspect',String(id)],{windowsHide:true,timeout:5000,maxBuffer:64000,encoding:'utf8'},(error,out)=>{if(error){reject(Error('无法验证播放进程，请重新打开同频后共享；暂时仅共享画面'));return}try{resolve(JSON.parse(out.replace(/^\uFEFF/,'')))}catch{reject(Error('播放进程验证失败，暂时仅共享画面'))}}));
 }
 async probeDesktop(id,started){
  if(!Number.isSafeInteger(id)||id<=0||!/^\d{15,20}$/.test(String(started||'')))throw Error('播放窗口身份无效');
  return new Promise((resolve,reject)=>execFile(this.helper,['--desktop-sources',String(id),started],{windowsHide:true,timeout:8000,maxBuffer:1000000,encoding:'utf8'},(error,out)=>{if(error){reject(Error('无法访问 Windows 应用声音会话，请确认正在使用新版完整客户端'));return}try{const value=JSON.parse(out.replace(/^\uFEFF/,''));if(value.protocol!=='tongpin-desktop-mix-v1'||!Array.isArray(value.sources))throw Error();resolve({otherApplications:value.sources.filter(s=>!s.excluded).length})}catch{reject(Error('桌面声音组件版本不一致，请重新运行新版完整客户端'))}}));
 }
 async start({id,started,exclude=false,windowPid,rootPid,sharing=false,desktop=false,blocked=[]}){
  if(!Number.isSafeInteger(id)||id<=0||!exclude&&typeof started!=='string')throw Error('请选择列表中的应用');
  let source;
  if(exclude||desktop){const info=await this.inspect(id);if(!info.supported)throw Error('当前 Windows 不支持安全共享声音，暂时仅共享画面');if(info.protocol!=='tongpin-process-audio-v2'||info.pid!==id||info.name?.toLowerCase()!=='msedgewebview2'||info.started!==started||!Number.isSafeInteger(windowPid)||!Number.isSafeInteger(rootPid)||!info.ancestors?.includes(windowPid)||!info.ancestors?.includes(rootPid))throw Error('同频播放进程身份已变化，暂时仅共享画面，请重新打开同频');source={id,started,name:desktop?'桌面声音 · 自动排除同频':'系统声音 · 已隔离同频播放进程'}}
  else{const list=await this.sources(sharing);if(!list.supported)throw Error('当前系统不支持单个应用音频，请升级到 Windows 11 或选择浏览器标签页');source=list.sources.find(s=>s.id===id&&s.started===started);if(!source)throw Error('这个应用已经关闭或重启，请刷新列表后重新选择')}

  this.stop();
  const child=spawn(this.helper,[desktop?'--desktop-mix':exclude?'--exclude':'--capture',String(id),String(process.pid),String(source.started),...(desktop?[blocked.join(',')]:[])],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  const session={mode:desktop?'desktop':exclude?'legacy':'application',child,ticket:randomBytes(24).toString('hex'),socket:null,source,used:false};this.session=session;
  let partial=Buffer.alloc(0);child.on('error',()=>{});child.stderr.on('data',bytes=>{const text=bytes.toString();const pos=text.indexOf('ERROR ');if(pos>=0)this.lastError={at:Date.now(),message:text.slice(pos+6).trim().slice(0,400)}});
  child.stdout.on('data',data=>{const block=Buffer.concat([partial,data]),n=block.length-block.length%4;partial=block.subarray(n);const ws=session.socket;if(n&&ws?.readyState===1&&ws.bufferedAmount<192000)ws.send(block.subarray(0,n),{binary:true,compress:false})});
  child.once('exit',()=>{if(this.session===session)this.session=null;clearTimeout(session.expiry);session.socket?.close(1000,'应用音频已结束')});
  try{
   await new Promise((resolve,reject)=>{let message='';const timeout=setTimeout(()=>reject(Error('音频初始化超时，请确认应用正在运行')),12000);
    const done=(error)=>{clearTimeout(timeout);child.stderr.off('data',read);child.off('error',failed);child.off('exit',exited);error?reject(error):resolve()};
    const read=d=>{message+=d.toString();if(message.includes('READY '))done();else if(message.includes('ERROR '))done(Error(message.replace(/^.*ERROR /s,'').trim()))};
    const failed=()=>done(Error('无法启动应用音频组件'));const exited=()=>done(Error(message.trim()||'应用音频组件已退出'));
    child.stderr.on('data',read);child.once('error',failed);child.once('exit',exited);
   });
   session.expiry=setTimeout(()=>{if(this.session===session&&!session.socket)this.stop()},6000);session.expiry.unref();
   return {ticket:session.ticket,source:source.name,sampleRate:48000,channels:2,...(desktop?{isolation:'foreign-session-mix-v1'}:exclude?{isolation:'webview-process-v2'}:{})};
  }catch(e){this.lastError={at:Date.now(),message:e.message};if(this.session===session)this.stop();throw e}
 }
 attach(ws,ticket){
  const s=this.session;if(!s||s.ticket!==ticket||s.used){ws.close(1008,'授权已失效');return}
  s.used=true;s.socket=ws;clearTimeout(s.expiry);ws.on('error',()=>{});ws.once('close',()=>{if(this.session===s)this.stop()});
 }
 stop(ticket){if(ticket&&this.session?.ticket!==ticket)return {ok:true};const s=this.session;this.session=null;if(s){clearTimeout(s.expiry);s.socket?.close(1000,'已停止一起听');s.child.kill()}return {ok:true}}
}
