import {DesktopService} from './service.mjs';
import {startupProgress,startupReady} from './startup-status.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';import path from 'node:path';
async function main(){
 const root=path.dirname(process.argv[1]),statusFile=process.argv.find(a=>a.startsWith('--status='))?.slice(9),dataDir=process.env.TONGPIN_DATA||path.join(process.env.LOCALAPPDATA||root,'GardenerSoundRoost','data');
 mkdirSync(dataDir,{recursive:true});if(statusFile)process.env.TONGPIN_STATUS_FILE=statusFile;
 startupProgress(statusFile,'正在准备频道资料…');
 const service=new DesktopService({root,dataDir});service.autoQuitUI=!process.env.TONGPIN_NATIVE_WINDOW;const origin=await service.startGateway();
 await service.maintenance.boot(message=>startupProgress(statusFile,message));
 await startupReady(statusFile,origin,service.gatewayToken);
 let closing=false;const close=async()=>{if(closing)return;closing=true;await service.close();process.exit(0)};
 service.onInstallUpdate=async data=>{if(!statusFile)throw Error('请从客户端 EXE 启动后更新');const temp=statusFile+'.update.tmp';writeFileSync(temp,JSON.stringify(data));const {renameSync}=await import('node:fs');renameSync(temp,statusFile+'.update');setTimeout(()=>console.log('TONGPIN_UPDATE_READY'),180)};
 service.onRestart=()=>console.log('TONGPIN_RESTART_READY');service.onQuit=()=>void close();process.on('SIGINT',()=>void close());process.on('SIGTERM',()=>void close());
 const parent=Number(process.env.TONGPIN_PARENT_PID);if(Number.isInteger(parent)&&parent>0){const monitor=setInterval(()=>{try{process.kill(parent,0)}catch{void close()}},2000);monitor.unref()}
 console.log('声栖已启动 '+origin);
}
main().catch(e=>{console.error(e.stack);process.exit(1)});

