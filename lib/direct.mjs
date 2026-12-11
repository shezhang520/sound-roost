import {savedMusicQuality,musicQuality,musicBitrate,MUSIC_QUALITIES} from './music-quality.mjs';
import {tuneNetwork,allocateMedia,voiceRtpSample} from './network-tuning.mjs';
import {liveProfile,stereoDescription} from './media-quality.mjs';
import {displayLatency} from './connection-health.mjs';
const failed=pc=>pc.connectionState==='failed'||pc.iceConnectionState==='failed';
const disconnected=pc=>pc.connectionState==='disconnected'||pc.iceConnectionState==='disconnected';
const connected=pc=>pc.connectionState==='connected'&&!disconnected(pc)&&!failed(pc);
// RTP media over WebRTC; the local server is used only for authenticated signaling.
export class DirectRTC{
 constructor(id,iceServers,send,onRemote,onRoute){Object.assign(this,{id,iceServers,send,onRemote,onRoute});this.links=new Map();this.media=[null,null,null,null,null];this.closed=false;this.quality='1080';this.listenQuality=savedMusicQuality();this.peerPolicies=new Map();this.online=()=>{for(const [id,link] of this.links)this.recover(id,link)};globalThis.addEventListener?.('online',this.online)}
 ensure(id){
  if(this.closed||id===this.id)return;if(this.links.has(id))return this.links.get(id);
  const pc=new RTCPeerConnection({iceServers:this.iceServers,bundlePolicy:'max-bundle'}),trans=this.id<id?['audio','video','audio','audio','video'].map(kind=>pc.addTransceiver(kind,{direction:'sendrecv'})):[];
  const link={id,pc,trans,making:false,ignore:false,answerPending:false,polite:this.id>id,pending:[],media:{audio:new MediaStream(),video:new MediaStream(),music:new MediaStream(),system:new MediaStream(),camera:new MediaStream()},ready:false,rtt:null,latencySamples:[],tuning:tuneNetwork(),signalQueue:Promise.resolve(),restarts:0,lastPong:0};this.links.set(id,link);
  const isHealthy=()=>connected(pc)&&link.channel?.readyState==='open';
  const route=()=>{
   const healthy=isHealthy();
   if(!healthy&&(failed(pc)||disconnected(pc)))this.recover(id,link);
   const delay=healthy?(link.wasDirect?1000:500):!failed(pc)&&disconnected(pc)?400:0;
   if(link.routeTimer&&link.routeWanted===healthy&&link.routeDelay<=delay)return;
   clearTimeout(link.routeTimer);link.routeTimer=null;
   if(link.ready===healthy)return;
   link.routeWanted=healthy;link.routeDelay=delay;
   link.routeTimer=setTimeout(()=>{
    link.routeTimer=null;
    if(this.closed||this.links.get(id)!==link||isHealthy()!==healthy)return;
    link.ready=healthy;
    if(healthy){link.wasDirect=true;link.restarts=0}
    this.onRoute(id,healthy,link.media);
   },delay);
  };
  const channel=ch=>{link.channel=ch;ch.onopen=()=>{route();link.ping=setInterval(()=>{if(ch.readyState==='open'){link.lastPing=performance.now();ch.send(JSON.stringify({ping:link.lastPing,musicQuality:this.listenQuality}))}},2000);link.lastPing=performance.now();ch.send(JSON.stringify({ping:link.lastPing,musicQuality:this.listenQuality}))};ch.onclose=()=>{clearInterval(link.ping);route()};ch.onerror=()=>{};ch.onmessage=e=>{try{const d=JSON.parse(e.data);if(Number.isFinite(d.ping)&&ch.readyState==='open')ch.send(JSON.stringify({pong:d.ping}));if(Object.hasOwn(MUSIC_QUALITIES,d.musicQuality)&&d.musicQuality!==link.remoteListenQuality){link.remoteListenQuality=d.musicQuality;void this.apply(link).catch(()=>{})}if(Object.hasOwn(MUSIC_QUALITIES,d.musicQualityAck)&&Number.isFinite(d.musicBitrate)&&d.musicBitrate>=16000&&d.musicBitrate<=320000)link.musicListeningStatus={quality:d.musicQualityAck,bitrate:d.musicBitrate,at:performance.now()};if(d.pong===link.lastPing){if(!link.hasIceRTT)link.rtt=displayLatency(link.latencySamples,performance.now()-d.pong)??link.rtt;link.lastPong=performance.now()}}catch{}}};
  if(this.id<id)channel(pc.createDataChannel('tongpin-control',{ordered:false,maxRetransmits:0}));else pc.ondatachannel=e=>channel(e.channel);
  pc.onicecandidate=e=>{if(e.candidate&&!this.closed)void this.send(id,{candidate:e.candidate.toJSON()}).catch(()=>{})};
  pc.ontrack=e=>{const i=pc.getTransceivers().indexOf(e.transceiver),stream=i===4?link.media.camera:i===1?link.media.video:i===3?link.media.music:i===2?link.media.system:link.media.audio;if(!stream.getTrackById(e.track.id))stream.addTrack(e.track);if(i===0)this.audioBuffer(e.receiver,Math.max(85,link.tuning.target));if(i===3)this.audioBuffer(e.receiver,160);e.track.onunmute=()=>{if(link.ready)this.onRemote(id,link.media)};if(link.ready)this.onRemote(id,link.media)};
  pc.onnegotiationneeded=async()=>{try{if(this.closed||this.id>id)return;link.making=true;await pc.setLocalDescription(stereoDescription(pc.signalingState==='have-remote-offer'?await pc.createAnswer():await pc.createOffer()));if(!this.closed)await this.send(id,{description:pc.localDescription.toJSON()})}catch(e){link.error=e.message}finally{link.making=false}};
  pc.onconnectionstatechange=route;pc.oniceconnectionstatechange=route;link.statsTimer=setInterval(()=>void this.inspect(link).catch(()=>{}),1500);
  void this.apply(link).catch(()=>{});return link;
 }
 async signal(id,data){if(this.closed)return;const link=this.ensure(id);if(!link)return;link.signalQueue=link.signalQueue.catch(()=>{}).then(()=>this.processSignal(id,link,data));return link.signalQueue}
 async processSignal(id,link,data){if(this.closed)return;const pc=link.pc;if(data.restartIce){this.recover(id,link,true);return}
  if(data.description){const d=data.description;if(d.type==='offer'&&this.id<id)return;if(d.type==='answer'&&pc.signalingState!=='have-local-offer')return;if(d.type==='offer'&&pc.signalingState==='have-remote-offer')return;await pc.setRemoteDescription(d);link.trans=pc.getTransceivers().slice(0,5);for(const transceiver of link.trans)transceiver.direction='sendrecv';await this.apply(link);for(const candidate of link.pending)await pc.addIceCandidate(candidate).catch(()=>{});link.pending=[];if(d.type==='offer'){await pc.setLocalDescription(stereoDescription(pc.signalingState==='have-remote-offer'?await pc.createAnswer():await pc.createOffer()));await this.send(id,{description:pc.localDescription.toJSON()})}}
  else if(data.candidate&&!link.ignore){if(pc.remoteDescription)await pc.addIceCandidate(data.candidate);else if(link.pending.length<100)link.pending.push(data.candidate)}
 }
 recover(id,link,requested=false){
  if(this.closed||link.restarts>=5)return;
  if(requested)link.restartRequested=true;
  if(link.restart||!link.restartRequested&&!disconnected(link.pc)&&!failed(link.pc))return;
  link.restart=setTimeout(()=>{
   link.restart=null;
   if(this.closed||this.links.get(id)!==link)return;
   const force=link.restartRequested;link.restartRequested=false;
   if(!force&&!disconnected(link.pc)&&!failed(link.pc))return;
   link.restarts++;
   if(this.id<id)link.pc.restartIce();else void this.send(id,{restartIce:true}).catch(()=>{});
   clearTimeout(link.retryCheck);
   link.retryCheck=setTimeout(()=>this.recover(id,link),8000);
  },Math.min(16000,1500*2**link.restarts));
 }
 audioBuffer(receiver,target){
  try{if('jitterBufferTarget' in receiver&&Math.abs((receiver.jitterBufferTarget??0)-target)>=5)receiver.jitterBufferTarget=target}catch{}
 }
 async inspect(link){
  if(this.closed||!connected(link.pc))return;
  const stats=await link.pc.getStats();
  if(this.closed||this.links.get(link.id)!==link||!connected(link.pc))return;
  let available,iceRTT,iceSample;
  for(const s of stats.values())if(s.type==='candidate-pair'&&s.state==='succeeded'&&s.nominated){
   available=s.availableOutgoingBitrate;iceRTT=s.currentRoundTripTime;iceSample=s.id+':'+(s.responsesReceived??s.timestamp);
  }
  const hasIceRTT=Number.isFinite(iceRTT);
  if(hasIceRTT!==link.hasIceRTT)link.latencySamples.length=0;
  link.hasIceRTT=hasIceRTT;
  if(hasIceRTT&&iceSample!==link.lastIceSample){
   link.lastIceSample=iceSample;link.rtt=displayLatency(link.latencySamples,iceRTT*1000)??link.rtt;
  }
  const voice=link.trans[0];
  const sample=voice?voiceRtpSample(stats,voice,link.lastVoiceStats):{};
  link.lastVoiceStats=sample.counters;
  link.tuning=tuneNetwork(link.tuning,{...sample,available});
  const voiceStable=(sample.loss||0)<.02&&(sample.remoteLoss||0)<.02&&(sample.jitter||0)<30&&(sample.remoteJitter||0)<30;
  link.clearVoiceSamples=voiceStable?Math.min(2,(link.clearVoiceSamples||0)+1):0;
  if(voice)this.audioBuffer(voice.receiver,Math.max(85,link.tuning.target));
  const music=link.trans[3];
  if(music&&link.media.music.getAudioTracks().some(track=>!track.muted)){
   const sample=voiceRtpSample(stats,music,link.lastMusicStats);
   link.lastMusicStats=sample.counters;link.musicTuning=tuneNetwork(link.musicTuning,sample);
   this.audioBuffer(music.receiver,Math.max(160,link.musicTuning.target+60));
  }
  await this.apply(link);
 }
 disposeLink(link){clearInterval(link.ping);clearInterval(link.statsTimer);clearTimeout(link.routeTimer);clearTimeout(link.restart);clearTimeout(link.retryCheck)}
 apply(link){link.applyQueue=(link.applyQueue||Promise.resolve()).catch(()=>{}).then(()=>this.closed||link.pc.connectionState==='closed'?undefined:this.applyCurrent(link));return link.applyQueue}
 async applyCurrent(link){
  const policy=this.peerPolicies.get(link.id)||{},media=this.media.map((track,i)=>policy.deaf&&[0,2,3].includes(i)?null:track);
  await Promise.all(link.trans.map((t,i)=>t.sender.track===media[i]?Promise.resolve():t.sender.replaceTrack(media[i])));
  const screen=liveProfile('screen',String(Math.min(Number(link.quality||this.quality),Number(this.quality))));
  const camera=liveProfile('camera',link.cameraQuality);
  const tuning=link.tuning,allocation=allocateMedia(tuning,screen.bitrate,{mic:!!media[0],screen:!!media[1],system:!!media[2],music:!!media[3],camera:!!media[4],cameraBitrate:camera.bitrate,listenBitrate:musicBitrate(link.remoteListenQuality)});
  // Disabling the last video sender can leave the browser's estimate stuck
  // at audio-only rates. After speech recovers, try one low-rate video track.
  const probe=allocation.videoPaused&&link.clearVoiceSamples>=2?(media[1]?1:media[4]?4:0):0;
  const rates=[allocation.mic,allocation.screen,allocation.system,allocation.music,allocation.camera];
  if(probe)rates[probe]=96000;
  link.videoPaused=allocation.videoPaused&&!probe;
  for(let i=0;i<link.trans.length;i++)try{
   const sender=link.trans[i].sender,parameters=sender.getParameters(),encoding=parameters.encodings?.[0];
   if(!encoding)continue;
   const video=i===1||i===4;
   const next={maxBitrate:Math.max(i===0?16000:20000,rates[i]||0),active:!!media[i]&&(i===0||rates[i]>=24000),priority:i===0?'high':video?'very-low':'medium',networkPriority:i===0?'high':video?'low':'medium'};
   if(video){
    const height=media[i]?.getSettings().height||1080,target=i===4?camera.height:screen.height;
    const limited=i===probe?Math.min(target,360):tuning.budget&&rates[i]<350000?Math.min(target,480):target;
    const fps=i===probe?8:i===4?Math.min(24,allocation.fps):allocation.fps;
    Object.assign(next,{maxFramerate:fps,scaleResolutionDownBy:Math.max(1,height/limited)});
   }
   const degradation=i===1?'maintain-resolution':'balanced';
   if(Object.entries(next).some(([key,value])=>encoding[key]!==value)||video&&parameters.degradationPreference!==degradation){
    Object.assign(encoding,next);
    if(video)parameters.degradationPreference=degradation;
    await sender.setParameters(parameters);
   }
   if(i===3&&media[i]&&link.channel?.readyState==='open')link.channel.send(JSON.stringify({musicQualityAck:musicQuality(link.remoteListenQuality),musicBitrate:next.maxBitrate}));
  }catch{}
 }
 setPeerPolicies(people){const previous=this.peerPolicies||new Map();this.peerPolicies=new Map(people.map(peer=>[peer.id,peer]));const muted=peer=>!!(peer?.deaf||(Number(peer?.media_locks||0)&2));for(const link of this.links.values())if(muted(previous.get(link.id))!==muted(this.peerPolicies.get(link.id)))void this.apply(link).catch(()=>{})}
 setListeningQuality(value){this.listenQuality=musicQuality(value);for(const link of this.links.values())if(link.channel?.readyState==='open')link.channel.send(JSON.stringify({musicQuality:this.listenQuality}))}
 async setQuality(value,id,stream='screen'){if(id){const link=this.links.get(id);if(link){link[stream==='camera'?'cameraQuality':'quality']=value;await this.apply(link)}}else{this.quality=value;await Promise.all([...this.links.values()].map(link=>this.apply(link)))}}
 /** @param {MediaStream|null} mic @param {MediaStream|null} screen @param {MediaStream|null} music @param {MediaStream|null} camera */
 async setMedia(mic,screen,music,camera=null){this.media=[mic?.getAudioTracks()[0]?.enabled?mic.getAudioTracks()[0]:null,screen?.getVideoTracks()[0]||null,screen?.getAudioTracks()[0]||null,music?.getAudioTracks()[0]||null,camera?.getVideoTracks()[0]||null];await Promise.all([...this.links.values()].map(link=>this.apply(link)))}
 reconcile(ids){for(const id of ids)this.ensure(id);for(const [id,link]of this.links)if(!ids.includes(id)){this.disposeLink(link);link.pc.close();this.links.delete(id);this.onRoute(id,false,null)}}
 isReady(id){return!!this.links.get(id)?.ready}
 metrics(){return Object.fromEntries([...this.links].map(([id,link])=>[id,{direct:link.ready,latency:link.ready?link.rtt:null,jitter:Math.round(link.tuning.jitter),loss:Math.round(link.tuning.loss*100),buffer:link.trans[0]?.receiver.jitterBufferTarget??link.tuning.target,connection:link.pc.connectionState,ice:link.pc.iceConnectionState,signaling:link.pc.signalingState,error:link.error||null}]))}
 close(){this.closed=true;globalThis.removeEventListener?.('online',this.online);for(const [id,link] of this.links){link.ready=false;this.disposeLink(link);link.pc.close();this.onRoute(id,false,null)}this.links.clear()}
}
