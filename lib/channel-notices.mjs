import {setOutput} from './audio-devices.mjs';

// Stable account IDs, rather than connection IDs, prevent reconnects from sounding like new members.
export class ChannelPresence {
 constructor(){this.initialized=false;this.people=new Map();this.pending=new Map();this.left=new Map();this.lastSnapshot=0}
 update(peers,self,now=Date.now()){
  if(!self||!peers.some(p=>p.user_id===self))return[];
  const people=new Map(peers.filter(p=>p.user_id&&p.user_id!==self&&p.role!=='robot').map(p=>[p.user_id,p]));
  if(!this.initialized||now-this.lastSnapshot>15000){this.initialized=true;this.people=people;this.pending.clear();this.left.clear();this.lastSnapshot=now;return[]}
  this.lastSnapshot=now;const events=[];
  for(const[id,p]of people){if(!this.people.has(id)&&!this.pending.has(id)&&now-(this.left.get(id)??-Infinity)>10000)events.push({kind:'join',id,name:p.name});this.pending.delete(id)}
  for(const[id,p]of this.people)if(!people.has(id)&&!this.pending.has(id))this.pending.set(id,{name:p.name,at:now+2500});
  this.people=people;
  for(const[id,at]of this.left)if(now-at>10000)this.left.delete(id);
  return events.concat(this.flush(now));
 }
 flush(now=Date.now()){const events=[];for(const[id,p]of this.pending)if(now>=p.at){this.pending.delete(id);if(!this.people.has(id)){this.left.set(id,now);events.push({kind:'leave',id,name:p.name})}}return events}
 deadline(){return Math.min(Infinity,...Array.from(this.pending.values(),p=>p.at))}
}

export class ChannelSounds {
 constructor(options,{audio=src=>new Audio(src),clock=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id)}={}){Object.assign(this,{options,audio,clock,schedule,cancel});this.room='';this.self='';this.presence=new ChannelPresence();this.players=new Map();this.timer=null;this.epoch=0;this.lastSound=-Infinity}
 observe(room,peers,self){if(this.room!==room||this.self!==self){this.reset();this.room=room;this.self=self}this.emit(this.presence.update(peers,self,this.clock()));this.arm()}
 arm(){if(this.timer!==null)this.cancel(this.timer);this.timer=null;const deadline=this.presence.deadline();if(Number.isFinite(deadline))this.timer=this.schedule(()=>{this.timer=null;this.emit(this.presence.flush(this.clock()));this.arm()},Math.max(0,deadline-this.clock()))}
 allowed(){const o=this.options();return !!this.room&&o.enabled!==false&&!o.deaf&&Number(o.volume)>0}
 emit(events){if(!events.length||!this.allowed()||this.clock()-this.lastSound<750)return;this.lastSound=this.clock();void this.play(events.at(-1).kind)}
 async play(kind){const epoch=++this.epoch;try{let player=this.players.get(kind);if(!player){player=this.audio('/channel-'+kind+'.wav');player.preload='auto';this.players.set(kind,player)}const o=this.options();await setOutput(player,o.output||'');if(epoch!==this.epoch||!this.allowed())return;for(const audio of this.players.values())audio.pause();player.volume=Math.max(0,Math.min(1,Number(this.options().volume)||0))*.45;player.currentTime=0;await player.play()}catch{/* A blocked notification must never interrupt the call or request device permissions. */}}
 silence(){this.epoch++;for(const player of this.players.values())player.pause()}
 reset(){this.silence();if(this.timer!==null)this.cancel(this.timer);this.timer=null;this.room='';this.self='';this.presence=new ChannelPresence();this.lastSound=-Infinity}
 dispose(){this.reset();for(const player of this.players.values()){player.removeAttribute('src');player.load()}this.players.clear()}
}
