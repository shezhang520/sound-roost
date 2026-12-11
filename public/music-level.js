// Slow common gain preserves stereo balance; the following compressor catches peaks.
class MusicLevel extends AudioWorkletProcessor{
 constructor(){super();this.power=0;this.gain=1;this.warm=0}
 process(inputs,outputs){const input=inputs[0],output=outputs[0];if(!input?.length)return true;let sum=0,count=0;for(const channel of input)for(const x of channel){sum+=x*x;count++}const rms=sum/Math.max(1,count),alpha=1-Math.exp(-128/(sampleRate*.35));this.power+=(rms-this.power)*alpha;this.warm+=128;let wanted=this.power>1e-7?Math.min(16,Math.max(.25,.1/Math.sqrt(this.power))):this.gain;if(this.warm<sampleRate*.2)wanted=1;const smoothing=1-Math.exp(-128/(sampleRate*(wanted<this.gain?.08:1.2)));const start=this.gain;this.gain+=(wanted-this.gain)*smoothing;for(let c=0;c<output.length;c++){const source=input[Math.min(c,input.length-1)];for(let i=0;i<output[c].length;i++)output[c][i]=(source?.[i]||0)*(start+(this.gain-start)*i/output[c].length)}return true}
}
registerProcessor('tongpin-music-level',MusicLevel);
