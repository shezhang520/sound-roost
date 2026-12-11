// Lossless, bounded local PCM forwarding. Pause the producer instead of dropping audio.
const HIGH_WATER=76800,LOW_WATER=38400;
export class MusicPcmPipe {
 constructor(socket,onPressure){this.socket=socket;this.onPressure=onPressure;this.queue=[];this.bytes=0;this.busy=false;this.closed=false;this.pressured=false;this.timer=null}
 pressure(value){if(this.pressured===value)return;this.pressured=value;this.onPressure(value)}
 push(bytes){if(this.closed||!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>15360||bytes.length%4)return;this.queue.push(bytes);this.bytes+=bytes.length;if(this.bytes+this.socket.bufferedAmount>=HIGH_WATER)this.pressure(true);if(this.bytes>576000){this.close();this.socket.close(1013,'音频通道积压，请重新添加机器人');return}this.flush()}
 retry(){if(!this.timer)this.timer=setTimeout(()=>{this.timer=null;this.flush()},20)}
 flush(){if(this.closed||this.busy)return;if(this.socket.readyState!==1){this.close();return}if(this.socket.bufferedAmount>HIGH_WATER){this.pressure(true);this.retry();return}if(!this.queue.length){if(this.socket.bufferedAmount<LOW_WATER)this.pressure(false);else if(this.pressured)this.retry();return}
  const chunks=[];let size=0;while(this.queue.length&&size+this.queue[0].length<=15360){const part=this.queue.shift();chunks.push(part);size+=part.length;this.bytes-=part.length}this.busy=true;
  try{this.socket.send(chunks.length===1?chunks[0]:Buffer.concat(chunks,size),{binary:true,compress:false},error=>{this.busy=false;if(this.closed)return;if(error){this.close();this.socket.close(1011,'音乐通道中断，请重新添加机器人');return}if(this.bytes+this.socket.bufferedAmount<LOW_WATER)this.pressure(false);this.flush()})}catch{this.busy=false;this.close();this.socket.close(1011,'音乐通道中断，请重新添加机器人')}
 }
 clear(){this.queue.length=0;this.bytes=0;if(this.timer){clearTimeout(this.timer);this.timer=null}this.pressure(false)}
 close(){if(this.closed)return;this.closed=true;this.clear()}
}
