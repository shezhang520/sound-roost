export function musicLabel(value){return String(value||'').replace(/^TPM1\|\d{13}\|/,'')}
export function musicTag(label,now=Date.now()){return 'TPM1|'+Math.floor(now)+'|'+String(label).slice(0,64)}
// A superseded generation never returns when its replacement ends. Only a new start can take focus.
export class MusicFocus{
 constructor(){this.active=new Map();this.retired=new Map()}
 update(peers,now=Date.now()){
  const ids=new Set();for(const p of peers){
   if(!p.music||p.role==='robot'&&(!p.mic||(p.media_locks&1))||p.role!=='robot'&&(p.media_locks&16))continue;
   ids.add(p.id);const source=String(p.music_source||''),match=source.match(/^TPM1\|(\d{13})\|/),stamp=match&&Math.abs(Number(match[1])-now)<7*86400000?Number(match[1]):this.active.get(p.id)?.stamp??now;
   this.active.set(p.id,{id:p.id,stamp,source});
  }
  for(const id of this.active.keys())if(!ids.has(id))this.active.delete(id);
  const candidates=[...this.active.values()].filter(p=>this.retired.get(p.id)?.source!==p.source).sort((a,b)=>b.stamp-a.stamp||b.id.localeCompare(a.id)),winner=candidates[0];
  if(winner)for(const p of candidates.slice(1))this.retired.set(p.id,{source:p.source,at:now});
  // Bound tombstones while retaining them across brief stale presence updates.
  for(const[id,value]of this.retired)if(now-value.at>7*86400000)this.retired.delete(id);
  while(this.retired.size>512)this.retired.delete(this.retired.keys().next().value);
  return winner?.id||'';
 }
}
