import {writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';

const temporarilyLocked=error=>['EBUSY','EPERM','EACCES'].includes(error.code);

export function startupProgress(file,message){
 if(!file)return;
 try{writeFileSync(file,JSON.stringify({starting:true,message}))}
 catch(error){if(!temporarilyLocked(error))throw error}
}

export async function startupReady(file,url,token){
 if(!file)return;
 const state=JSON.stringify({url,token,pid:process.pid});
 for(let attempt=0;;attempt++){
  try{writeFileSync(file,state);return}
  catch(error){
   if(!temporarilyLocked(error)||attempt>=9)throw error;
   await delay(50);
  }
 }
}
