import {ServerHome} from './server-home.mjs';
import {DedicatedServer} from './dedicated.mjs';import {mkdirSync} from 'node:fs';import path from 'node:path';
import {startupProgress,startupReady} from './startup-status.mjs';
async function main(){
 const root=path.dirname(process.argv[1]),statusFile=process.argv.find(a=>a.startsWith('--status='))?.slice(9),dataDir=process.env.TONGPIN_DATA||path.join(root,'data');
 mkdirSync(dataDir,{recursive:true});if(statusFile)process.env.TONGPIN_STATUS_FILE=statusFile;
 startupProgress(statusFile,'正在准备频道资料…');
 const home=await ServerHome.open(dataDir,{exeDir:process.env.TONGPIN_EXE_DIR||''});const controller=new DedicatedServer({root,dataDir:home.root,serverHome:home}),origin=await controller.start();
 await controller.service.maintenance.boot(message=>startupProgress(statusFile,message));
 await startupReady(statusFile,origin,controller.service.gatewayToken);
 let closing=false;const close=async()=>{if(closing)return;closing=true;await controller.close();process.exit(0)};
 controller.service.onRestart=()=>console.log('TONGPIN_RESTART_READY');controller.service.onQuit=()=>{console.log('TONGPIN_QUIT_READY');void close()};process.on('SIGINT',()=>void close());process.on('SIGTERM',()=>void close());const parent=Number(process.env.TONGPIN_PARENT_PID);if(Number.isInteger(parent)&&parent>0){const monitor=setInterval(()=>{try{process.kill(parent,0)}catch{void close()}},2000);monitor.unref()}
 console.log('声栖服务器已启动，本机管理界面 '+origin);
}
main().catch(e=>{console.error(e.stack);process.exit(1)});
