import {MusicEncoders,savedMusicQuality,musicQuality,MUSIC_QUALITIES,musicQueueBytes} from './music-quality.mjs';
import {MusicReceiver} from './music-receiver.mjs';
import {relayBudget,playoutTarget,scheduleAudio,VOICE_PRESSURE_BYTES,VOICE_QUEUE_BYTES} from './stream-stability.mjs';
import {defaultLiveQuality,liveOptions,liveProfile,liveStreams,validLiveQuality} from './media-quality.mjs';
import {displayLatency} from './connection-health.mjs';

const enc=new TextEncoder(),dec=new TextDecoder();
const maxVideoQueue=48000;
function packet(meta,chunk){
 const header=enc.encode(JSON.stringify(meta)),data=new Uint8Array(4+header.length+chunk.byteLength);
 new DataView(data.buffer).setUint32(0,header.length);data.set(header,4);chunk.copyTo(data.subarray(4+header.length));return data;
}
function videoOutput(){
 if(typeof MediaStreamTrackGenerator==='function'){
  const track=new MediaStreamTrackGenerator({kind:'video'}),writer=track.writable.getWriter();
  return {stream:new MediaStream([track]),write(frame){
   if(writer.desiredSize>0){
    const copy=frame.clone();
    void writer.write(copy).catch(()=>copy.close());
   }
  },close(){void writer.abort().catch(()=>{});track.stop()}};
 }
 const canvas=document.createElement('canvas');canvas.width=canvas.height=2;
 const context=canvas.getContext('2d',{alpha:false}),stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
 return {stream,write(frame){
  if(canvas.width!==frame.displayWidth)canvas.width=frame.displayWidth;
  if(canvas.height!==frame.displayHeight)canvas.height=frame.displayHeight;
  context?.drawImage(frame,0,0);track.requestFrame();
 },close(){track.stop();canvas.width=canvas.height=2}};
}
export class HostRelayRTC{
 constructor(id,room,onRemote,onStatus){
  this.id=id;this.room=room;this.onRemote=onRemote;this.onStatus=onStatus;this.closed=false;this.remotes=new Map();this.decoders=new Map();this.captures=new Map();this.rtt=null;this.needKey=true;this.retries=0;this.lastPong=0;this.videoQuality='1080';this.listenQuality=savedMusicQuality();this.listenStats=new Map();this.flow=relayBudget();this.flowTimer=setInterval(()=>this.tuneFlow(),1000);this.clockAt=performance.now();this.uiBusyUntil=0;
  this.clockTimer=setInterval(()=>{const now=performance.now();if(now-this.clockAt>160)this.uiBusyUntil=now+1500;this.clockAt=now},100);
  this.latencySamples=[];
  this.context=new AudioContext({sampleRate:48000,latencyHint:'interactive'});void this.context.resume();
  this.connect();
 }
 connect(){
  if(this.closed)return;
  const ws=new WebSocket(location.origin.replace('http:','ws:').replace('https:','wss:')+'/media?'+new URLSearchParams({room:this.room,peer:this.id}));
  this.ws=ws;this.mainReady=false;ws.binaryType='arraybuffer';
  const ping=()=>ws.send(JSON.stringify({type:'ping',time:performance.now(),rtt:this.rtt}));
  ws.onopen=()=>{
   if(this.ws!==ws||this.closed)return;
   ws.send(JSON.stringify({type:'music-variants',version:1}));
   ws.send(JSON.stringify({type:'music-quality',value:this.listenQuality}));
   this.announceLiveTracks(true);
   this.needKey=true;this.lastPong=performance.now();
   let lastTick=this.lastPong,resumeUntil=0;
   this.pingTimer=setInterval(()=>{
    const now=performance.now();
    // A resumed WebView can run this timer before it dispatches queued pongs.
    if(now-lastTick>5000)resumeUntil=now+5000;
    lastTick=now;
    if(now>resumeUntil&&now-this.lastPong>18000){ws.close(4000,'Media heartbeat timeout');return}
    if(ws.readyState===1)ping();
   },3000);
   ping();
  };
  ws.onmessage=e=>{
   if(this.ws!==ws||this.closed)return;
   if(typeof e.data!=='string'){this.receive(e.data);return}
   try{
    const m=JSON.parse(e.data);
    if(m.type==='lanes'||m.type==='pong'){
     if(!this.mainReady){this.mainReady=true;this.retries=0;this.lastPong=performance.now();this.onStatus('已连接房主 · 加密中转')}
     if(m.type==='lanes'){
      this.listenSupported=m.musicVariants===1;
      if(m.audio===true)this.openAudioLane();
      if(m.voice===true){this.voiceSupported=true;this.openAudioLane('voice')}
      if(m.music===true&&!this.musicReceiveDisabled&&!this.musicReceiver)this.musicReceiver=new MusicReceiver(this);
     }else if(Number.isFinite(m.time)){
      this.lastPong=performance.now();
      if((!this.proxyRttAt||this.lastPong-this.proxyRttAt>8500)&&
       this.lastPong>this.uiBusyUntil&&this.lastPong-this.clockAt<160)this.measureLatency(this.lastPong-m.time,'page');
     }
    }
    if(m.type==='music-control')this.musicControl(m);
    if(m.type==='live-profiles')this.setLiveProfiles(m.profiles);
    if(m.type==='music-profiles'&&Array.isArray(m.profiles)){this.musicProfiles=m.profiles;this.captures.get('music')?.musicPool?.setProfiles(m.profiles)}
    if(m.type==='music-quality'){this.listenSupported=!!m.supported;this.listenAppliedQuality=m.active;this.listenAckValue=m.value;this.listenAckAt=performance.now();this.listenMode=m.mode;this.listenHealth={level:Number.isInteger(m.networkLevel)?Math.max(0,Math.min(3,m.networkLevel)):0,at:performance.now()}}
    if(m.type==='proxy-flow')this.proxyFlow(m);
    if(m.type==='proxy-rtt'&&Number.isFinite(m.rtt)&&m.rtt>=0&&m.rtt<15000){
     this.proxyRttAt=performance.now();this.measureLatency(m.rtt,'native');
    }
    if(m.type==='keyframe')this.needKey=true;
    this.control?.(m);
   }catch{}
  };
  ws.onclose=e=>{
   if(this.ws!==ws)return;
   this.mainReady=false;clearInterval(this.pingTimer);
   this.liveProfiles=null;
   // A main-lane watchdog expiry can leave the audio sockets usable.
   if(this.closed||e.code>=4001)this.closeSideLanes();
   if(!this.closed&&e.code===4003){this.onFatal?.(e.reason||'你已被管理员移出频道');return}
   if(!this.closed){
    // Keep the independent music buffer alive through a signalling reconnect.
    this.onStatus('房主连接中断，正在重连');this.reconnectTimer=setTimeout(()=>this.connect(),Math.min(8000,500*2**Math.min(4,this.retries++))*(.85+Math.random()*.3));
   }
  };
  ws.onerror=()=>{};
 }
 closeSideLanes(){
  clearTimeout(this.audioReconnect);clearTimeout(this.voiceReconnect);
  const audio=this.audioWS,voice=this.voiceWS;this.audioWS=this.voiceWS=null;this.udpVoiceActive=false;this.udpVoiceMode='tcp';this.voiceSafetyBuffer(0);audio?.close();voice?.close();
  this.musicReceiver?.close();this.musicReceiver=null;
 }
 reconnectMedia(){
  if(this.closed)return;
  clearTimeout(this.reconnectTimer);clearInterval(this.pingTimer);
  const old=this.ws;this.ws=null;this.mainReady=false;this.liveProfiles=null;this.retries=0;
  this.closeSideLanes();old?.close();this.connect();
 }
 measureLatency(rtt,source){
  if(this.latencySource!==source){this.latencySource=source;this.latencySamples.length=0}
  this.rtt=displayLatency(this.latencySamples,rtt)??this.rtt;
 }
 openAudioLane(lane='audio'){
  const voice=lane==='voice',property=voice?'voiceWS':'audioWS',retry=voice?'voiceReconnect':'audioReconnect';
  if(this.closed||!this.mainReady||this[property]&&this[property].readyState<2)return;
  const ws=new WebSocket(location.origin.replace('http:','ws:').replace('https:','wss:')+'/media?'+new URLSearchParams({room:this.room,peer:this.id,lane}));
  this[property]=ws;ws.binaryType='arraybuffer';
  ws.onmessage=e=>{
   if(this[property]!==ws||this.closed)return;
   if(typeof e.data!=='string'){this.receive(e.data);return}
   try{
    const m=JSON.parse(e.data);
    if(m.type==='proxy-flow')this.proxyFlow(m);
    if(voice&&m.type==='proxy-voice-udp'){
     this.udpVoiceActive=m.active===true;
     this.udpVoiceMode=this.udpVoiceActive&&['udp','mixed','tcp'].includes(m.mode)?m.mode:this.udpVoiceActive?'udp':'tcp';
     this.voiceSafetyBuffer(Number.isFinite(m.reserve)?m.reserve:this.udpVoiceMode==='mixed'?100:0);
     this.status?.();
    }
    if(voice&&m.type==='voice-pressure')this.remoteVoicePressureUntil=performance.now()+5000;
   }catch{}
  };
  ws.onerror=()=>{};ws.onclose=()=>{
   if(this[property]!==ws)return;
   this[property]=null;if(voice){this.udpVoiceActive=false;this.udpVoiceMode='tcp';this.voiceSafetyBuffer(0);this.status?.()}
   if(!this.closed&&this.mainReady)this[retry]=setTimeout(()=>this.openAudioLane(lane),1500);
  };
 }
 announceLiveTracks(force=false){
  if(this.ws?.readyState!==1)return;
  const tracks=liveStreams.filter(stream=>this.captures.has(stream));
  const value=JSON.stringify({type:'live-variants',version:1,tracks});
  if(force||value!==this.liveAnnouncement){this.liveAnnouncement=value;this.ws.send(value)}
 }
 setLiveProfiles(profiles){
  if(!profiles||!liveStreams.every(stream=>Array.isArray(profiles[stream])&&profiles[stream].length<=3&&profiles[stream].every(value=>validLiveQuality(stream,value))))return;
  this.liveProfiles=profiles;
 }
 sendEncoded(stream,kind,chunk,config,musicQuality,musicBitrate,liveQuality){
  const pool=kind==='audio'&&this.captures.get(stream)?.musicPool,voice=kind==='audio'&&stream==='mic'&&!pool,socket=voice&&this.voiceWS?.readyState===1?this.voiceWS:kind==='audio'&&this.audioWS?.readyState===1?this.audioWS:this.ws;if(this.closed||socket?.readyState!==1)return;
  const voiceFallback=this.voiceSupported&&this.voiceWS?.readyState!==1&&this.captures.has('mic');
  if(kind==='video'&&voiceFallback&&this.audioWS?.readyState!==1){this.needKey=true;return}
  if(socket.bufferedAmount>(kind==='video'?48000:voice?VOICE_QUEUE_BYTES:voiceFallback?VOICE_QUEUE_BYTES/2:pool?musicQueueBytes(pool.wireRate):socket===this.audioWS?16000:64000)){if(kind==='video')this.needKey=true;return}
  const cfg={...config};if(cfg.description)cfg.description=Array.from(new Uint8Array(cfg.description));
  socket.send(packet({peer:this.id,epoch:this.captures.get(stream)?.epoch,stream,kind,type:chunk.type,timestamp:chunk.timestamp,duration:chunk.duration||0,config:cfg,...(musicQuality&&musicQuality!=='legacy'?{musicQuality,musicBitrate}:{}),...(liveQuality?{liveQuality}:{})},chunk));
 }
 /** @param {MediaStream|null} mic @param {MediaStream|null} screen @param {MediaStream|null} music @param {MediaStream|null} camera */
 proxyFlow(m){if(!['main','voice','audio'].includes(m.lane)||!Number.isFinite(m.queued)||m.queued<0)return;this.proxyQueues||=new Map();this.proxyQueues.set(m.lane,{queued:Math.min(4000000,m.queued),at:performance.now()})}
 actualQueue(lane,socket){const sample=this.proxyQueues?.get(lane);return Math.max(socket?.bufferedAmount||0,sample&&performance.now()-sample.at<2500?sample.queued:0)}
 voiceQueue(){if(this.voiceWS?.readyState===1)return this.actualQueue('voice',this.voiceWS);if(!this.captures.has('mic'))return 0;return this.audioWS?.readyState===1?this.actualQueue('audio',this.audioWS):this.actualQueue('main',this.ws)}
 tuneFlow(){this.reportPlaybackHealth();this.flow=relayBudget(this.flow,{queued:this.actualQueue('main',this.ws),audioQueued:this.actualQueue('audio',this.audioWS),voiceQueued:this.voiceQueue(),voicePressure:this.voiceUnderPressure()});for(const [key,cap] of this.captures){if(cap.musicPool){if(!this.musicProfiles)cap.musicPool.legacyRate(this.flow.musicBitrate);continue}if(!cap.audioConfig)continue;const bitrate=key==='mic'?this.flow.voiceBitrate:this.flow.musicBitrate;if(bitrate!==cap.audioConfig.bitrate&&cap.encoder.state==='configured'){try{cap.audioConfig={...cap.audioConfig,bitrate};cap.encoder.configure(cap.audioConfig)}catch{}}}}
 voiceUnderPressure(){return performance.now()<Math.max(this.remoteVoicePressureUntil||0,this.localVoicePressureUntil||0)}
 signalAudioPressure(){
  const now=performance.now(),voice=this.voiceWS;
  if(voice?.readyState!==1||now<this.uiBusyUntil||now<(this.nextVoicePressureAt||0)||voice.bufferedAmount>VOICE_PRESSURE_BYTES)return;
  this.nextVoicePressureAt=now+750;this.localVoicePressureUntil=now+5000;
  voice.send('{"type":"voice-pressure"}');
 }
 reportPlaybackHealth(){
  const now=performance.now();if(now<(this.nextHealthAt||0)||this.ws?.readyState!==1)return;this.nextHealthAt=now+2000;
  let level=0;for(const state of this.decoders.values())if(state.continuous&&now-state.lastArrival<2500){
   if(now>=this.uiBusyUntil)level=Math.max(level,state.jitter>65||state.networkGap>180?3:state.jitter>35||state.networkGap>90?2:state.jitter>18?1:0);
   state.networkGap=0;
  }
  // Report only our own bounded playback health; a busy UI is not evidence of network congestion.
  this.ws.send(JSON.stringify({type:'playback-health',level}));
 }
 setListeningQuality(value){this.listenQuality=musicQuality(value);if(this.ws?.readyState===1)this.ws.send(JSON.stringify({type:'music-quality',value:this.listenQuality}));}
 musicListeningStatus(peer){const status=this.listenStats.get(peer);return status?{...status,networkLevel:this.listenHealth&&performance.now()-this.listenHealth.at<6000?this.listenHealth.level:0}:null}
 recordMusicQuality(meta){if(meta.musicQuality&&Object.hasOwn(MUSIC_QUALITIES,meta.musicQuality))this.listenStats.set(meta.peer,{quality:meta.musicQuality,bitrate:meta.musicBitrate,at:performance.now()});}
 musicControl(value){
  if(!/^[a-f0-9-]{36}$/.test(value?.peer)||!/^[a-f0-9-]{36}$/.test(value?.epoch)||!Number.isSafeInteger(value.revision)||value.revision<1||!['reset','pause','resume'].includes(value.action))return;
  this.musicControls||=new Map();const previous=this.musicControls.get(value.peer);if(previous&&previous.revision>=value.revision)return;
  if(this.musicControls.size>=512&&!this.musicControls.has(value.peer))this.musicControls.delete(this.musicControls.keys().next().value);
  this.musicControls.set(value.peer,value);this.musicReceiver?.control(value);this.listenStats.delete(value.peer);
  for(const[key,state]of this.decoders)if(key.startsWith(value.peer+':')&&state.continuous)this.disposeDecoder(key,state);
 }
 disposeDecoder(key,state){
  this.decoders.delete(key);state.closed=true;
  state.pcm=null;
  if(state.player){state.player.disconnect();state.player.port.close()}
  for(const source of state.sources||[])try{source.stop();source.disconnect()}catch{}
  if(state.codec.state!=='closed')state.codec.close();
 }
 audioPlayoutModule(){return this.playoutModule||=this.context.audioWorklet.addModule('/music-receiver-player.js')}
 voiceSafetyBuffer(ms){
  this.voiceReserveMs=ms;
  for(const state of this.decoders.values())if(state.voice)state.player?.port.postMessage({type:'voice-reserve',ms});
 }
 setupAudioPlayout(state,destination){
  if(!this.context.audioWorklet||typeof AudioWorkletNode!=='function')return;
  state.pcm=[];
  void this.audioPlayoutModule().then(()=>{
   if(state.closed||this.closed)return;
   const player=new AudioWorkletNode(this.context,'tongpin-music-receiver',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{speech:!state.continuous,voice:state.voice,robot:state.robot,sharedMusic:state.continuous&&!state.robot}});
   if(state.voice&&this.voiceReserveMs)player.port.postMessage({type:'voice-reserve',ms:this.voiceReserveMs});
   if(state.voice||state.continuous&&!state.robot){
    player.port.onmessage=({data})=>{
     if(!state.closed&&!this.closed&&(data?.type==='underrun'||data?.type==='music-reserve-low'&&performance.now()-state.lastArrival<850))this.signalAudioPressure();
    };
   }
   player.connect(destination);state.player=player;
   for(const bytes of state.pcm)player.port.postMessage(bytes,[bytes]);
   state.pcm=null;
  }).catch(()=>{state.pcm=null});
 }
 playAudio(state,audio,destination){
  if(state.player||state.pcm){
   const left=new Float32Array(audio.numberOfFrames),right=audio.numberOfChannels>1?new Float32Array(audio.numberOfFrames):left;
   audio.copyTo(left,{planeIndex:0,format:'f32-planar'});
   if(right!==left)audio.copyTo(right,{planeIndex:1,format:'f32-planar'});
   // Preserve short gaps in speech after both relay paths have been merged.
   // Splicing the next packet directly onto the previous one distorts speech.
   const missing=state.voice&&state.audioEnd!==undefined?Math.round((audio.timestamp-state.audioEnd)*.048):0;
   const gap=missing>=240?Math.min(5760,missing):0;
   if(state.voice)state.audioEnd=audio.timestamp+audio.numberOfFrames*1e6/audio.sampleRate;
   const samples=new Float32Array((gap+left.length)*2);
   if(gap)for(let i=0;i<96;i++){
    const fade=1-(i+1)/96;
    samples[i*2]=(state.lastLeft||0)*fade;samples[i*2+1]=(state.lastRight||0)*fade;
   }
   for(let i=0;i<left.length;i++){
    const fade=gap?Math.min(1,(i+1)/96):1;
    samples[(gap+i)*2]=left[i]*fade;samples[(gap+i)*2+1]=right[i]*fade;
   }
   if(state.voice){state.lastLeft=left.at(-1);state.lastRight=right.at(-1)}
   if(state.player)state.player.port.postMessage(samples.buffer,[samples.buffer]);
   else{if(state.pcm.length>=24)state.pcm.shift();state.pcm.push(samples.buffer)}
   return;
  }
  const buffer=this.context.createBuffer(audio.numberOfChannels,audio.numberOfFrames,audio.sampleRate);
  for(let i=0;i<audio.numberOfChannels;i++)audio.copyTo(buffer.getChannelData(i),{planeIndex:i,format:'f32-planar'});
  const plan=scheduleAudio(this.context.currentTime,state.next,state.target,buffer.duration,state.continuous);
  if(plan.drop)return;
  const source=this.context.createBufferSource();source.buffer=buffer;source.connect(destination);
  source.playbackRate.value=plan.rate;source.start(plan.at);state.next=plan.next;
  state.sources.add(source);source.onended=()=>{state.sources.delete(source);source.disconnect()};
 }
 setQuality(value){if(this.videoQuality===value)return;this.videoQuality=value;this.needKey=true}
 /** @param {MediaStream|null} mic @param {MediaStream|null} screen @param {MediaStream|null} music @param {MediaStream|null} camera */
 async setMedia(mic,screen,music=null,camera=null){
  const tracks={camera:camera?.getVideoTracks()[0]||null,music:music?.getAudioTracks()[0]||null,mic:mic?.getAudioTracks()[0]?.enabled?mic.getAudioTracks()[0]:null,screen:screen?.getVideoTracks()[0]||null,system:screen?.getAudioTracks()[0]||null};
  for(const [key,track]of Object.entries(tracks)){
   if(this.captures.get(key)?.track===track)continue;
   this.stopCapture(key);
   if(track){const cap={track,stopped:false,epoch:crypto.randomUUID()};this.captures.set(key,cap);try{if(key==='screen'||key==='camera')await this.startVideo(cap,key);else await this.startAudio(key,cap)}catch(e){this.stopCapture(key);throw Error('媒体编码启动失败：'+e.message)}}
  }
  this.announceLiveTracks();
 }
 stopCapture(key){
  const cap=this.captures.get(key);if(!cap)return;cap.stopped=true;
  cap.musicPool?.close();cap.reader?.cancel().catch(()=>{});cap.source?.disconnect();cap.worklet?.disconnect();cap.gain?.disconnect();if(cap.encoder?.state!=='closed')cap.encoder?.close();
  for(const {encoder} of cap.videoEncoders?.values()||[])if(encoder.state!=='closed')encoder.close();
  this.captures.delete(key);
 }
 async startAudio(key,cap){
  await this.context.resume();
  const channels=key==='mic'?1:2;
  const config={codec:'opus',sampleRate:48000,numberOfChannels:channels,bitrate:channels===2?this.flow.musicBitrate:64000};
  if(!(await AudioEncoder.isConfigSupported(config)).supported)throw Error('当前环境不支持 Opus 音频编码');
  const encoder=key==='music'?new MusicEncoders((tier,chunk,cfg,rate)=>this.sendEncoded(key,'audio',chunk,cfg,tier,rate),e=>this.onStatus('音频编码异常：'+e.message)):new AudioEncoder({output:(chunk,metadata)=>this.sendEncoded(key,'audio',chunk,metadata.decoderConfig||config),error:e=>this.onStatus('音频编码异常：'+e.message)});
  if(key==='music'){cap.musicPool=encoder;if(this.musicProfiles)encoder.setProfiles(this.musicProfiles)}else{encoder.configure(config);cap.encoder=encoder;cap.audioConfig=config;}
  if(!this.workletReady)this.workletReady=this.context.audioWorklet.addModule('/audio-capture.js');await this.workletReady;
  if(cap.stopped)return;
  const source=this.context.createMediaStreamSource(new MediaStream([cap.track]));
  const worklet=new AudioWorkletNode(this.context,'tongpin-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[channels],processorOptions:{channels}});
  const gain=this.context.createGain();gain.gain.value=0;source.connect(worklet);worklet.connect(gain);gain.connect(this.context.destination);
  Object.assign(cap,{source,worklet,gain});let frames=0;
  worklet.port.onmessage=e=>{
   if(cap.stopped||!cap.musicPool&&encoder.state!=='configured')return;
   const {samples,frames:count,captured}=e.data;const music=key!=='mic',maxAge=music?.65:.22,maxQueued=music?24:5;if(Number.isFinite(captured)&&this.context.currentTime-captured>maxAge){frames+=count;return}const data=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:count,numberOfChannels:channels,timestamp:Math.round(frames*1000000/48000),data:samples});frames+=count;
   if((cap.musicPool?cap.musicPool.queued:encoder.encodeQueueSize)<maxQueued)encoder.encode(data);data.close();
  };
 }
 async startVideo(cap,key='screen'){
  if(typeof MediaStreamTrackProcessor==='undefined')throw Error('当前环境不支持屏幕帧读取');
  const reader=new MediaStreamTrackProcessor({track:cap.track}).readable.getReader();cap.reader=reader;
  const encoders=cap.videoEncoders=new Map();
  let last=-Infinity;
  void(async()=>{try{
   while(!cap.stopped&&!this.closed){
    const {value:frame,done}=await reader.read();if(done)break;
    try{
     if(cap.stopped||this.closed)break;
     const wideArea=this.rtt>=35;
     const fps=key==='camera'?Math.min(24,this.flow.fps):this.flow.fps;
     if(this.flow.videoPaused||frame.timestamp-last<950000/fps||this.actualQueue('main',this.ws)>96000)continue;
     const tiers=this.liveProfiles?.[key]??['legacy'];
     for(const [tier,state] of encoders)if(!tiers.includes(tier)){if(state.encoder.state!=='closed')state.encoder.close();encoders.delete(tier)}
     if(!tiers.length)continue;
     if(this.needKey){
      for(const entry of this.captures.values())for(const state of entry.videoEncoders?.values()||[])state.needKey=true;
      this.needKey=false;
     }
     const presets=tiers.map(tier=>{
      const sourceCap=key==='screen'?Number(tier==='legacy'?this.videoQuality:this.sourceQuality||this.videoQuality):1080;
      const requested=tier==='legacy'?(key==='screen'?this.videoQuality:defaultLiveQuality(key)):tier;
      const limit=Math.min(Number(requested),sourceCap,frame.displayHeight,this.flow.scale<.42?720:2160);
      const supported=liveProfile(key,requested,limit);
      // Reserve the tier's wire budget while avoiding unnecessary bitrate for
      // a camera or screen whose actual source is smaller.
      const tierForSize=liveOptions(key).find(value=>Number(value)>=limit)||requested;
      return{...supported,bitrate:Math.min(supported.bitrate,liveProfile(key,tierForSize).bitrate)};
     });
     const sum=presets.reduce((total,value)=>total+value.bitrate,0);
     // Keep simultaneous camera and screen encoders below the relay's wire
     // limit, with space for variable-rate bursts and packet overhead.
     const ceiling=key==='camera'?4000000:this.captures.has('camera')?22500000:27000000;
     const scale=this.flow.scale*Math.min(1,ceiling/sum,Math.max(...presets.map(value=>value.bitrate))*1.25/sum);
     for(let i=0;i<tiers.length;i++){
      const tier=tiers[i],preset=presets[i];let state=encoders.get(tier);
      if(!state){
       state={needKey:true,keyAt:-Infinity,configuredAt:0};
       state.encoder=new VideoEncoder({output:(chunk,metadata)=>{
        if(!cap.stopped&&encoders.get(tier)===state)this.sendEncoded(key,'video',chunk,metadata.decoderConfig||{codec:'vp8',codedWidth:state.config.width,codedHeight:state.config.height},undefined,undefined,tier==='legacy'?undefined:tier);
       },error:e=>this.onStatus('画面编码异常：'+e.message)});
       encoders.set(tier,state);
      }
      if(state.encoder.state==='closed'||state.encoder.encodeQueueSize>2)continue;
      const factor=Math.min(1,preset.height/frame.displayHeight,4096/frame.displayWidth);
      const height=Math.max(2,Math.floor(frame.displayHeight*factor/2)*2),width=Math.max(2,Math.floor(frame.displayWidth*factor/2)*2);
      const bitrate=Math.max(160000,Math.round(preset.bitrate*scale/50000)*50000),now=performance.now();
      const previous=state.config,resizeNeeded=!previous||previous.width!==width||previous.height!==height;
      const rateChange=previous&&(bitrate<previous.bitrate*.6||now-state.configuredAt>750&&(Math.abs(bitrate-previous.bitrate)>previous.bitrate*.2||preset.framerate!==previous.framerate));
      if(resizeNeeded||rateChange){
       state.config={codec:'vp8',width,height,bitrate,framerate:preset.framerate,latencyMode:'realtime',...(wideArea?{bitrateMode:'constant'}:{})};
       state.encoder.configure(state.config);state.configuredAt=now;state.needKey=true;
      }
      const keyFrame=state.needKey||frame.timestamp-state.keyAt>=1000000;
      let encoded=frame;
      if(width!==frame.displayWidth||height!==frame.displayHeight){
       if(state.resize?.width!==width||state.resize?.height!==height){
        state.resize=new OffscreenCanvas(width,height);state.draw=state.resize.getContext('2d',{alpha:false});
       }
       state.draw.drawImage(frame,0,0,width,height);encoded=new VideoFrame(state.resize,{timestamp:frame.timestamp});
      }
      try{state.encoder.encode(encoded,{keyFrame})}finally{if(encoded!==frame)encoded.close()}
      if(keyFrame){state.keyAt=frame.timestamp;state.needKey=false}
     }
     last=frame.timestamp;
    }finally{frame.close()}
   }
  }catch(e){if(!cap.stopped&&!this.closed)this.onStatus('屏幕读取已中断：'+e.message)}})();
 }
 remote(id){
  if(!this.remotes.has(id)){
   const screen=videoOutput(),camera=videoOutput(),destination=this.context.createMediaStreamDestination(),
    musicDestination=this.context.createMediaStreamDestination(),systemDestination=this.context.createMediaStreamDestination();
   const media={video:screen.stream,camera:camera.stream,audio:destination.stream,music:musicDestination.stream,system:systemDestination.stream};
   const remote={screen,camera,destination,musicDestination,systemDestination,media};this.remotes.set(id,remote);this.onRemote(id,media);
  }return this.remotes.get(id);
 }
 acceptsRelayFrom(_id){return true}
 receive(buffer){
  if(this.closed)return;
  try{
   const view=new DataView(buffer),length=view.getUint32(0);if(length>8192||length+4>buffer.byteLength)return;
   const meta=JSON.parse(dec.decode(new Uint8Array(buffer,4,length)));
   if(meta.peer===this.id||!/^[a-f0-9-]{36}$/.test(meta.peer)||!this.acceptsRelayFrom(meta.peer)||!['mic','system','screen','music','camera'].includes(meta.stream))return;
   const control=this.musicControls?.get(meta.peer);if(meta.kind==='audio'&&control&&(control.action==='pause'||meta.epoch!==control.epoch))return;
   let config=meta.config;
   if(meta.kind==='video'){if(config?.codec!=='vp8'||config.codedWidth>4096||config.codedHeight>2160)return}
   else if(meta.kind==='audio'){if(config?.codec!=='opus'||config.sampleRate!==48000||![1,2].includes(config.numberOfChannels))return}
   else return;
   if(meta.kind==='audio'&&['mic','music'].includes(meta.stream)&&this.peerPolicies?.get(meta.peer)?.role==='robot'&&this.musicReceiver?.ingest(buffer))return;
   const data=new Uint8Array(buffer,4+length),remote=this.remote(meta.peer),key=meta.peer+':'+meta.stream,stamp=meta.timestamp/1000;
   let decoder=this.decoders.get(key),retired=decoder?.retired||[];
   if(meta.kind==='audio'){
    if(!Number.isFinite(stamp)||meta.epoch&&retired.includes(meta.epoch))return;
    // The voice and fallback lanes can overlap. Late frames from the same
    // capture must never flush audio that is already queued to play.
    if(decoder&&decoder.epoch===meta.epoch&&stamp<=decoder.lastStamp&&(meta.epoch||stamp>=decoder.lastStamp-200))return;
   }
   if(decoder&&(meta.epoch&&decoder.epoch!==meta.epoch||meta.kind==='audio'&&!meta.epoch&&stamp<decoder.lastStamp-200)){
    if(meta.kind==='audio'&&decoder.epoch)retired=[...retired,decoder.epoch].slice(-4);
    this.disposeDecoder(key,decoder);decoder=null;
   }
   this.recordMusicQuality(meta);
   if(meta.kind==='video'){const output=meta.stream==='camera'?remote.camera:remote.screen;
    config={codec:'vp8',codedWidth:config.codedWidth,codedHeight:config.codedHeight};
    if(!decoder){
     if(meta.type!=='key')return;
     const codec=new VideoDecoder({output:frame=>{try{if(!this.closed)output.write(frame)}finally{frame.close()}},error:()=>{if(this.decoders.get(key)?.codec===codec)this.decoders.delete(key)}});
     codec.configure(config);decoder={codec,epoch:meta.epoch,config:JSON.stringify(config),liveQuality:meta.liveQuality,awaitKey:false};this.decoders.set(key,decoder);
    }
    if(decoder.codec.state==='closed'){this.decoders.delete(key);return}
    if(decoder.codec.decodeQueueSize>3)decoder.awaitKey=true;
    if(decoder.awaitKey&&meta.type!=='key')return;
    const format=JSON.stringify(config);
    if(meta.type==='key'&&(decoder.awaitKey||decoder.config!==format||decoder.liveQuality!==meta.liveQuality)){
     decoder.codec.reset();decoder.codec.configure(config);decoder.config=format;decoder.liveQuality=meta.liveQuality;decoder.awaitKey=false;
    }
    decoder.codec.decode(new EncodedVideoChunk({type:meta.type,timestamp:meta.timestamp,data}));
   }else{
    if(this.context.state==='suspended'&&!this.audioResume)this.audioResume=this.context.resume().catch(()=>{}).finally(()=>{this.audioResume=null});
    const robot=this.peerPolicies?.get(meta.peer)?.role==='robot',continuous=meta.stream==='music'||robot;
    if(!decoder){
     if(config.description)config.description=new Uint8Array(config.description);
     const destination=meta.stream==='music'?remote.musicDestination:meta.stream==='system'?remote.systemDestination:remote.destination;
     const state={next:0,epoch:meta.epoch,retired,codec:null,pending:[],sources:new Set(),jitter:0,lastArrival:0,lastStamp:-Infinity,target:continuous?.32:.055,continuous,robot,voice:meta.stream==='mic'&&!continuous,networkGap:0};
     state.codec=new AudioDecoder({output:audio=>{
      try{
       const received=state.pending.shift();if(this.closed||state.closed||received!==undefined&&performance.now()-received>(state.continuous?1600:250))return;
       this.playAudio(state,audio,destination);
      }finally{audio.close()}
     },error:()=>{if(this.decoders.get(key)===state)this.disposeDecoder(key,state)}});
     state.codec.configure(config);
     decoder=state;this.decoders.set(key,decoder);this.setupAudioPlayout(state,destination);
    }
    const arrival=performance.now();
    if(decoder.lastArrival){
     const delta=(arrival-decoder.lastArrival)-(stamp-decoder.lastStamp),deviation=Math.abs(delta);
     if(continuous&&arrival>=this.uiBusyUntil)decoder.networkGap=Math.max(decoder.networkGap||0,Math.max(0,delta));
     // The worklet reports real underruns. A late packet can be harmless
     // while there is still enough speech queued on the playback clock.
     if(decoder.voice&&!decoder.player&&!decoder.pcm&&delta>125&&decoder.next<=this.context.currentTime+.03)this.signalAudioPressure();
     decoder.jitter+=(Math.min(250,deviation)-decoder.jitter)/16;
    }
    decoder.lastArrival=arrival;decoder.lastStamp=stamp;
    decoder.target=playoutTarget(decoder.target,decoder.jitter,continuous);
    if(decoder.codec.state!=='closed'&&decoder.codec.decodeQueueSize<(continuous?64:12)){
     decoder.pending.push(arrival);if(decoder.pending.length>64)decoder.pending.shift();
     try{decoder.codec.decode(new EncodedAudioChunk({type:meta.type,timestamp:meta.timestamp,data}))}catch(error){decoder.pending.pop();throw error}
    }
   }
  }catch{}
 }
 signal(_id,_data){return Promise.resolve()}
 releaseRemote(id,notify=true){this.musicReceiver?.remove(id);const remote=this.remotes.get(id);if(!remote)return;this.remotes.delete(id);for(const [key,decoder] of this.decoders)if(key.startsWith(id+':'))this.disposeDecoder(key,decoder);remote.screen.close();remote.camera.close();for(const node of [remote.destination,remote.musicDestination,remote.systemDestination]){node.stream.getTracks().forEach(track=>track.stop());try{node.disconnect()}catch{}}if(notify)this.onRemote(id,null)}
 reconcile(ids){for(const id of this.remotes.keys())if(!ids.includes(id))this.releaseRemote(id)}
 latency(){return Promise.resolve(this.rtt)}
 close(){this.closed=true;clearInterval(this.flowTimer);clearInterval(this.clockTimer);clearInterval(this.pingTimer);clearTimeout(this.reconnectTimer);clearTimeout(this.audioReconnect);clearTimeout(this.voiceReconnect);this.musicReceiver?.close();this.voiceWS?.close();this.audioWS?.close();this.ws?.close(1000);for(const key of this.captures.keys())this.stopCapture(key);for(const id of [...this.remotes.keys()])this.releaseRemote(id,false);void this.context.close()}
}
