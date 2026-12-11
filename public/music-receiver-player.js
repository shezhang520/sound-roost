// First-party music playout. The decoder worker talks directly to this audio thread.
class MusicReceiverPlayer extends AudioWorkletProcessor {
 constructor(){
  super();this.capacity=131072;this.samples=new Float32Array(this.capacity*2);this.read=0;this.frames=0;this.phase=0;this.baseTarget=28800;this.target=this.baseTarget;this.started=false;this.fade=0;this.underruns=0;this.dropped=0;this.ticks=0;this.link=null;
  // Use the audio device's clock, not UI timers. A short outage may enlarge the
  // safety buffer, but must not leave this listener permanently behind peers.
  this.clock=0;this.stableSince=0;this.lastArrival=-1;this.lastDuration=.02;this.speed=1;
  this.port.onmessage=e=>{if(e.data?.type==='bind'&&e.ports[0]){this.link?.close();this.link=e.ports[0];this.link.onmessage=v=>this.receive(v.data);this.link.start()}};
 }
 receive(value){
  if(value?.type==='reset'){this.frames=this.read=this.phase=0;this.started=false;this.fade=0;this.target=this.baseTarget;this.speed=1;this.lastArrival=-1;this.stableSince=this.clock;return}
  if(!(value instanceof ArrayBuffer)||value.byteLength%8||value.byteLength>48000*2*4)return;
  const input=new Float32Array(value),count=input.length/2;
  if(!count)return;
  if(this.lastArrival>=0&&this.clock-this.lastArrival>Math.max(.12,this.lastDuration+.08))this.stableSince=this.clock;
  this.lastArrival=this.clock;this.lastDuration=count/48000;
  // 1.8 seconds maximum, fixed memory. Recover explicitly from a sustained overload.
  if(this.frames+count>86400){this.read=(this.read+this.frames)%this.capacity;this.dropped+=this.frames;this.frames=0;this.started=false;this.phase=0;this.speed=1;this.stableSince=this.clock}
  for(let f=0;f<count;f++){const at=(this.read+this.frames+f)%this.capacity;this.samples[at*2]=input[f*2];this.samples[at*2+1]=input[f*2+1]}this.frames+=count;
 }
 process(_,outputs){
  const out=outputs[0];if(!out?.length)return true;
  const dt=out[0].length/sampleRate;this.clock+=dt;
  const fresh=this.lastArrival>=0&&this.clock-this.lastArrival<=Math.max(.12,this.lastDuration+.08);
  if(!fresh)this.stableSince=this.clock;
  const stable=this.started&&fresh&&this.clock-this.stableSince>=5;
  // Reclaim at most 20 ms of extra buffering per stable second. No frames are
  // skipped for this recovery; the existing bounded ring remains the hard cap.
  if(stable&&this.frames>=this.baseTarget/2)this.target=Math.max(this.baseTarget,this.target-960*dt);
  const error=this.frames-this.target;
  const correction=Math.max(-.006,Math.min(.006,error/(stable?192000:1200000)));
  const wanted=this.started?1+correction:1,change=Math.max(-.004*dt,Math.min(.004*dt,wanted-this.speed));
  this.speed+=change;
  const step=48000/sampleRate*this.speed;
  for(let f=0;f<out[0].length;f++){
   if(!this.started&&this.frames>=this.target){this.started=true;this.fade=0;this.phase=0}
   if(this.started&&this.frames<3){this.started=false;this.underruns++;this.target=Math.min(48000,this.target+4800);this.stableSince=this.clock;this.speed=1}
   if(!this.started){for(const channel of out)channel[f]=0;continue}
   const next=(this.read+1)%this.capacity,ramp=Math.min(1,++this.fade/240)*Math.min(1,this.frames/240);
   for(let c=0;c<out.length;c++){const side=Math.min(c,1),a=this.samples[this.read*2+side],b=this.samples[next*2+side];out[c][f]=(a+(b-a)*this.phase)*ramp}
   this.phase+=step;const used=Math.floor(this.phase);this.phase-=used;this.read=(this.read+used)%this.capacity;this.frames-=used;
  }
  if(++this.ticks>=Math.ceil(sampleRate/128)){this.ticks=0;this.link?.postMessage({type:'stats',frames:this.frames,target:this.target,underruns:this.underruns,dropped:this.dropped,speed:this.speed,recovering:stable&&(this.target>this.baseTarget||error>960)})}
  return true;
 }
}
registerProcessor('tongpin-music-receiver',MusicReceiverPlayer);
