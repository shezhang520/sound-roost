class TongpinCapture extends AudioWorkletProcessor{
 constructor(options){super();this.channels=options.processorOptions?.channels||1;this.buffer=new Float32Array(960*this.channels);this.offset=0}
 process(inputs){const input=inputs[0];if(!input?.length)return true;for(let i=0;i<input[0].length;i++){
  for(let c=0;c<this.channels;c++){let sample;if(this.channels===1){sample=0;for(const channel of input)sample+=channel[i]||0;sample/=input.length}else sample=(input[c]||input[0])[i]||0;this.buffer[c*960+this.offset]=sample}
  if(++this.offset===960){this.port.postMessage({captured:currentTime,samples:this.buffer,frames:960,channels:this.channels},[this.buffer.buffer]);this.buffer=new Float32Array(960*this.channels);this.offset=0}
 }return true}
}
registerProcessor('tongpin-capture',TongpinCapture);
