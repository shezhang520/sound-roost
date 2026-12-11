import path from 'node:path';
import {createInterface} from 'node:readline';
import {DedicatedServer} from './dedicated.mjs';
import {ServerHome} from './server-home.mjs';
import {WindowsTerminalPanel} from './terminal-panel.mjs';

const runtimeRoot = path.dirname(process.argv[1]);
const installRoot = path.dirname(runtimeRoot);
let finish = () => {};
let shuttingDown = false;
const stop = () => { shuttingDown=true;finish('stop'); };
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,stop);
const commands=createInterface({input:process.stdin,output:process.stdout,terminal:!!process.stdin.isTTY&&!!process.stdout.isTTY});
commands.on('line',line=>{
 const command=line.trim().toLowerCase();
 if(command==='stop')stop();
 else if(command)console.log('输入 stop 停止服务端。');
});
commands.on('SIGINT',stop);

async function run() {
 let restart = false, wasActive = false, key, preferredPort;
 do {
  let resolveAction;
  const action = new Promise(resolve=>{resolveAction=resolve;});
  finish = resolveAction;
  console.log('[加载] 正在检查资料目录…');
  const home = await ServerHome.open(path.join(installRoot,'data'));
  let controller,panel;
  try {
   console.log('[加载] 正在读取主服务和频道配置…');
   controller = new DedicatedServer({root:runtimeRoot,dataDir:home.root,serverHome:home,manualStart:true});
   const service = controller.service;
   const activate = async (settings,channels) => {
    console.log('[启动] 已收到运行请求，正在应用配置…');
    const state = await controller.activate(settings,message=>console.log('[启动] '+message),channels);
    for(const room of state.rooms)if(room.listening)
     console.log(`[频道] ${room.name} · TCP ${room.port} · ${room.voiceUDP?'UDP '+(room.udpPort??room.port):'语音使用 TCP'}`);
    console.log(`[运行] 主服务 ${state.mainService.running?'已启动 · TCP '+state.mainService.port:'未启动'}，${state.channelsRunning} 个频道已启动。`);
    if(state.startupError)console.error(state.startupError);
    for(const room of state.rooms)if(room.listening&&!room.voiceUDP)
     console.warn(`频道「${room.name}」 UDP 未就绪，语音使用 TCP。 ${room.voiceUDPError}`);
    return state;
   };
   panel = service.terminalPanel = new WindowsTerminalPanel(controller,{key,preferredPort,activate,stop});
   const validateMain=controller.main.validate.bind(controller.main),validateChannel=controller.channels.validate.bind(controller.channels);
   controller.main.validate=value=>panel.checkServicePort(validateMain(value));
   controller.channels.validate=(value,id)=>panel.checkServicePort(validateChannel(value,id));
   service.onRestart=()=>finish('restart');
   console.log('[加载] 正在启动本机管理页…');
   const origin = await controller.start();
   await service.identity();
   if(panel.localStatus().restartRequired)console.warn('[管理] 指定的本机管理端口不可用，已分配临时端口。');
   await panel.remote.start();
   if(panel.remote.error)console.error('[管理] '+panel.remote.error);
   if(shuttingDown)break;
   key=panel.key;
   preferredPort=Number(new URL(origin).port);
   console.log(`\n声栖 ${service.version} · Windows 命令行服务器`);
   console.log('在此服务器的浏览器中打开本机管理链接：\n'+panel.url());
   console.log('资料目录：'+home.root);
   if(wasActive)await panel.apply();
   else console.log('等待「保存并运行」。启动后关闭网页可继续运行。');
   console.log('输入 stop 或按 Ctrl+C 停止。');
   if(shuttingDown)break;
   restart=await action==='restart';
   wasActive=!controller.activationPending;
   console.log(restart?'正在重启服务端…':'正在停止服务端…');
  } finally {
   try{await panel?.close();}
   finally{if(controller)await controller.close();else await home.close();}
  }
 } while(restart&&!shuttingDown);
}

run().catch(error=>{
 console.error('启动失败：'+error.message);
 process.exitCode=1;
}).finally(()=>{commands.close();process.stdin.pause();});
