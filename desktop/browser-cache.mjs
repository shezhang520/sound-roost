import fs from 'node:fs/promises';
import path from 'node:path';
import {noLinks} from './storage-location.mjs';

const MiB=1024*1024;
const limits=[['Cache',48*MiB],['Code Cache',32*MiB],['GPUCache',16*MiB]];
async function measure(folder,budget={files:0}){
 let size=0;
 for(const entry of await fs.readdir(folder,{withFileTypes:true})){
  if(entry.isSymbolicLink()||++budget.files>20000)throw Error('Unsafe or oversized browser cache');
  const file=path.join(folder,entry.name);
  size+=entry.isDirectory()?await measure(file,budget):(await fs.lstat(file)).size;
 }
 return size;
}
// Called before opening the native management or chat window. Other WebView profiles
// can still be active and are left to their own cache budgets.
export async function trimBrowserCache(data,clean){
 const result={bytes:0,freed:0,count:0};
 if(!data||!path.isAbsolute(data))return result;
 for(const [name,limit] of limits)try{
  const profile=noLinks(data,path.join(data,'webview-profile','EBWebView','Default'));
  const directory=noLinks(profile,path.join(profile,name));
  if(path.dirname(directory)!==profile||!(await fs.lstat(directory)).isDirectory())continue;
  const size=await measure(directory);
  if(size<=limit)continue;
  result.bytes+=size;result.count++;
  if(clean){
   await fs.rm(noLinks(profile,directory),{recursive:true,force:false,maxRetries:2,retryDelay:100});
   result.freed+=size;
  }
 }catch{}
 return result;
}
