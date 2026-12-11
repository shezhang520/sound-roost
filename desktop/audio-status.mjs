import {existsSync} from 'node:fs';
import {release} from 'node:os';
const problem=(code,reason)=>({available:false,code,reason});
export async function diagnoseAudio({capture,pid,playback,version,now=()=>Date.now()}){
 const system=release(),result={version,checkedAt:now(),system:'Windows '+system,checkCapturesAudio:false,application:problem('CHECK_FAILED','声音组件检查未完成，请重新检查'),desktop:problem('CHECK_FAILED','桌面声音检查未完成，请重新检查'),active:capture.session?.mode||null};
 if(capture.helper&&!existsSync(capture.helper)){result.application=result.desktop=problem('COMPONENT_MISSING','缺少声音组件，请退出后重新运行完整客户端 EXE；不要单独复制内部文件');return result}
 try{const base=await capture.inspect(pid);if(base.protocol!=='tongpin-process-audio-v2'){result.application=result.desktop=problem('COMPONENT_VERSION','声音组件版本不匹配，请退出后运行新版完整 EXE');return result}if(!base.supported){result.application=result.desktop=problem('WINDOWS_UNSUPPORTED','当前 Windows 不支持应用声音捕获（需要系统版本 20348 或以上）；单个浏览器标签页仍可共享声音');return result}result.application={available:true,code:'READY',reason:'应用声音组件可用'};
 }catch{result.application=result.desktop=problem('COMPONENT_UNAVAILABLE','无法读取声音组件，请退出后重新运行完整客户端 EXE；不要单独复制内部文件');return result}
 if(!playback?.id||!playback.started){result.desktop=problem('NATIVE_WINDOW_REQUIRED','尚未连接独立客户端的播放窗口；请从声栖客户端 EXE 打开，等待主界面加载后重试');return result}
 try{const info=await capture.inspect(playback.id);if(info.protocol!=='tongpin-process-audio-v2'||info.pid!==playback.id||info.name?.toLowerCase()!=='msedgewebview2'||info.started!==playback.started||!info.ancestors?.includes(playback.windowPid)||!info.ancestors?.includes(playback.rootPid)){result.desktop=problem('PLAYBACK_CHANGED','播放窗口身份已变化，桌面声音暂时不可用；请退出客户端后重新打开');return result}
  if(capture.session?.mode==='desktop'){result.desktop={available:true,code:'ACTIVE',reason:'桌面声音正在共享，声栖播放进程已隔离'};return result}
  const probe=await capture.probeDesktop(playback.id,playback.started);result.desktop={available:true,code:'READY',reason:probe.otherApplications?'桌面声音组件与声栖排除检查通过':'桌面声音检查通过；当前尚未发现其他应用的声音会话，可先播放音乐或视频',otherApplications:probe.otherApplications};
 }catch(error){result.desktop=problem('DESKTOP_CHECK_FAILED','桌面声音预检查未通过：'+String(error.message||'声音组件无响应').slice(0,220)+'。可以重新检查，或暂用指定应用/单个标签页声音')}
 if(capture.lastError)result.lastError={at:capture.lastError.at,message:String(capture.lastError.message).slice(0,400)};return result;
}
