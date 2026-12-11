import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import path from 'node:path';

export const activityName=value=>typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}]/gu,'').replace(/\s+/g,' ').trim().slice(0,64):'';
const states=new Set(['online','busy','away','playing']);
export const activityStatus=value=>states.has(value)?value:'playing';

export class ActivityPreference{
 constructor(folder){
  this.file=path.join(folder,'activity-preference.json');
  this.enabled=true;this.status='playing';this.name='';
  try{
   const saved=JSON.parse(readFileSync(this.file,'utf8'));
   this.enabled=saved.enabled!==false;
   this.status=activityStatus(saved.status);
  }catch{}
 }
 change(options={}){
  options??={};
  const before=this.name,previousStatus=this.status;
  const enabled=typeof options.enabled==='boolean'?options.enabled:this.enabled;
  const status=states.has(options.status)?options.status:this.status;
  if(enabled!==this.enabled||status!==this.status){
   const pending=this.file+'.tmp';
   try{writeFileSync(pending,JSON.stringify({enabled,...(status==='playing'?{}:{status})}));renameSync(pending,this.file)}
   finally{rmSync(pending,{force:true})}
   this.enabled=enabled;this.status=status;
  }
  if(!this.enabled||this.status!=='playing')this.name='';
  else if(typeof options.name==='string')this.name=activityName(options.name);
  return {enabled:this.enabled,status:this.status,changed:before!==this.name||previousStatus!==this.status};
 }
}
