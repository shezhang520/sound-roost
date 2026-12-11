// Stereo PCM received only from the locally authorized application capture.
class TongpinMusicPlayer extends AudioWorkletProcessor {
 constructor(){super();this.queue=[];this.offset=0;this.frames=0;this.port.onmessage=e=>{const b=new Int16Array(e.data);if(!b.length)return;this.queue.push(b);this.frames+=b.length/2;while(this.frames>14400&&this.queue.length>1){this.frames-=(this.queue.shift().length-this.offset)/2;this.offset=0}}}
 process(_inputs,outputs){const output=outputs[0];for(let f=0;f<output[0].length;f++){
  const first=this.queue[0];if(!first){for(const channel of output)channel[f]=0;continue}
  output[0][f]=first[this.offset++]/32768;if(output[1])output[1][f]=first[this.offset++]/32768;else this.offset++;
  this.frames--;if(this.offset>=first.length){this.queue.shift();this.offset=0}
 }return true}
}
registerProcessor('tongpin-music-player',TongpinMusicPlayer);
