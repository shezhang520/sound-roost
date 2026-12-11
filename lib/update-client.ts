// One poller shared by settings and the notification window.
type Snapshot={info:any,busy:boolean};
let snapshot:Snapshot={info:null,busy:false},timer:ReturnType<typeof setInterval>|null=null,polling=false,checking=false,lastCheck=0,lastPoll=0;
const listeners=new Set<()=>void>(),empty:Snapshot={info:null,busy:false};
function emit(patch:Partial<Snapshot>){snapshot={...snapshot,...patch};for(const listener of listeners)listener()}
export const updateSnapshot=()=>snapshot;
export const serverUpdateSnapshot=()=>empty;
async function poll(){const api=window.tongpin;if(!api||polling)return;const now=Date.now(),active=['downloading','verifying','installing'].includes(snapshot.info?.stage);if(now-lastPoll<(active?750:5000))return;polling=true;lastPoll=now;try{emit({info:await api.updateStatus()});if(now-lastCheck>=60000&&!checking&&!snapshot.busy&&!active){lastCheck=now;checking=true;void api.updateCheck().then(info=>emit({info})).catch(()=>{}).finally(()=>checking=false)}}catch{}finally{polling=false}}
function changed(){lastCheck=0;lastPoll=0;void poll()}
export function subscribeUpdates(fn:()=>void){listeners.add(fn);if(!timer&&typeof window!=='undefined'){timer=setInterval(()=>void poll(),800);window.addEventListener('tongpin-main-changed',changed);window.addEventListener('online',changed);void poll()}return()=>{listeners.delete(fn);if(!listeners.size&&timer){clearInterval(timer);timer=null;window.removeEventListener('tongpin-main-changed',changed);window.removeEventListener('online',changed)}}}
export async function updateAction(fn:()=>Promise<any>){if(snapshot.busy)return snapshot.info;emit({busy:true});try{const info=await fn();emit({info});return info}finally{try{if(window.tongpin)emit({info:await window.tongpin.updateStatus()})}catch{}emit({busy:false})}}
export function openUpdateDialog(){window.dispatchEvent(new Event('tongpin-show-update'))}
