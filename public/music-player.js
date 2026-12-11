// Locally authorized stereo PCM. A short reservoir absorbs native timer / pipe jitter.
// Fixed memory, bounded latency, gradual clock correction; microphone stays independent.
class TongpinMusicPlayer extends AudioWorkletProcessor {
 constructor(){super();this.capacity=16384;this.ring=new Int16Array(this.capacity*2);this.read=0;this.frames=0;this.phase=0;this.playing=false;this.target=2880;this.fade=0;this.underruns=0;this.dropped=0;
  this.port.onmessage=e=>{if(e.data?.type==='stats'){this.port.postMessage({type:'stats',frames:this.frames,target:this.target,underruns:this.underruns,dropped:this.dropped});return}if(!(e.data instanceof ArrayBuffer)||e.data.byteLength%4)return;const bytes=new Int16Array(e.data);let start=Math.max(0,bytes.length/2-14400);for(let f=start;f<bytes.length/2;f++){if(this.frames>=14400){this.read=(this.read+1)%this.capacity;this.frames--;this.dropped++;}const at=(this.read+this.frames)%this.capacity;this.ring[at*2]=bytes[f*2];this.ring[at*2+1]=bytes[f*2+1];this.frames++;}};
 }
 process(_inputs,outputs){const out=outputs[0];if(!out?.length)return true;const correction=Math.max(.98,Math.min(1.02,1+(this.frames-this.target)/192000)),step=48000/sampleRate*correction;
  for(let f=0;f<out[0].length;f++){
   if(!this.playing&&this.frames>=this.target){this.playing=true;this.fade=0;this.phase=0}
   if(this.playing&&this.frames<3){this.playing=false;this.underruns++;this.target=Math.min(5760,this.target+480);this.fade=0}
   if(!this.playing){for(const ch of out)ch[f]=0;continue}
   const next=(this.read+1)%this.capacity;this.fade=Math.min(1,this.fade+1/128);const tail=Math.min(1,this.frames/128),gain=this.fade*tail/32768;
   for(let c=0;c<out.length;c++){const side=Math.min(c,1),a=this.ring[this.read*2+side],b=this.ring[next*2+side];out[c][f]=(a+(b-a)*this.phase)*gain}
   this.phase+=step;const consumed=Math.floor(this.phase);this.phase-=consumed;this.read=(this.read+consumed)%this.capacity;this.frames-=consumed;
  }return true;
 }
}
registerProcessor('tongpin-music-player',TongpinMusicPlayer);
