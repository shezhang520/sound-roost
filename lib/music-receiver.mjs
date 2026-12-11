// Worker -> MessageChannel -> AudioWorklet bypasses UI scheduling for music playback.
export class MusicReceiver {
 constructor(engine){this.engine=engine;this.nodes=new Map();this.pending=new Map();this.allowed=null;this.closed=false;this.worker=new Worker('/music-receiver-worker.js');this.worker.onmessage=e=>{if(e.data?.type==='quality')this.engine.recordMusicQuality(e.data);if(e.data?.type==='stream')void this.stream(e.data).catch(()=>this.fallback());if(e.data?.type==='fallback')this.fallback()};this.worker.onerror=()=>this.fallback();this.worker.postMessage({type:'init',peer:engine.id,room:engine.room});for(const value of engine.musicControls?.values()||[])this.control(value)}
 async stream({peer,stream}){
  const key=peer+':'+stream;if(this.closed||this.nodes.has(key))return;if(this.allowed&&!this.allowed.has(peer)){this.remove(peer);return}const token=Symbol();this.pending.set(key,token);
  await this.engine.audioPlayoutModule();if(this.closed||this.pending.get(key)!==token)return;this.pending.delete(key);
  const remote=this.engine.remote(peer),node=new AudioWorkletNode(this.engine.context,'tongpin-music-receiver',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{robot:true}}),channel=new MessageChannel();
  node.connect(stream==='music'?remote.musicDestination:remote.destination);this.nodes.set(key,node);node.port.postMessage({type:'bind'},[channel.port1]);this.worker.postMessage({type:'bind',peer,stream},[channel.port2]);await this.engine.context.resume();
 }
 remove(peer){this.worker?.postMessage({type:'remove',peer});for(const key of this.pending.keys())if(key.startsWith(peer+':'))this.pending.delete(key);for(const[key,node]of this.nodes)if(key.startsWith(peer+':')){node.disconnect();node.port.close();this.nodes.delete(key)}}
 ingest(buffer){if(this.closed||!this.worker)return false;this.worker.postMessage({type:'packet',buffer},[buffer]);return true}
 control(value){if(!this.closed)this.worker?.postMessage({type:'control',control:value})}
 retain(peers){this.allowed=new Set(peers);for(const key of [...this.nodes.keys(),...this.pending.keys()]){const peer=key.split(':')[0];if(!this.allowed.has(peer))this.remove(peer)}}
 fallback(){if(this.closed)return;this.engine.musicReceiveDisabled=true;this.close();if(this.engine.musicReceiver===this)this.engine.musicReceiver=null}
 close(){if(this.closed)return;this.closed=true;this.pending.clear();for(const node of this.nodes.values()){node.disconnect();node.port.close()}this.nodes.clear();this.worker?.postMessage({type:'stop'});this.worker?.terminate();this.worker=null}
}
