import {liveViewRequest,validLiveQuality} from './media-quality.mjs';
import {HostRelayRTC} from './relay.mjs';import {DirectRTC} from './direct.mjs';
export class HybridRTC extends HostRelayRTC{
 constructor(id,room,onRemote,onStatus,{iceServers=[],sendSignal,onPeers,onEvent,onWatch,onMove,onFatal,mode='auto'}={}){
  super(id,room,onRemote,onStatus);this.mode=mode;this.peerIDs=[];this.peerPolicies=new Map();this.controlled=false;this.relayStreams=[null,null,null,null];this.relayQueue=Promise.resolve();this.relayRevision=0;this.relaySignal=sendSignal;this.viewQualities=new Map();this.requestedLiveQualities=new Map();this.sourceQuality='1080';Object.assign(this,{onPeers,onEvent,onWatch,onMove,onFatal});
  this.direct=new DirectRTC(id,iceServers,(target,data)=>{if(this.ws?.readyState===1){this.ws.send(JSON.stringify({type:'signal',target,data}));return Promise.resolve()}return this.relaySignal(target,data)},(peer,media)=>{if(this.direct.isReady(peer))this.onRemote(peer,media)},(peer,ready,media)=>{if(this.closed)return;if(!ready)this.needKey=true;if(ready){this.releaseRemote(peer,false);this.onRemote(peer,media)}else if(this.peerIDs.includes(peer)&&this.remotes.has(peer))this.onRemote(peer,this.remotes.get(peer).media);else this.onRemote(peer,null);this.sendRoutes();this.status();void this.refreshRelay().catch(()=>{})});
 }
 setPeerPolicies(people){for(const peer of people){const previous=this.peerPolicies.get(peer.id);if(!previous||Number(peer.media_revision||0)>=Number(previous.media_revision||0))this.peerPolicies.set(peer.id,peer)}for(const id of this.peerPolicies.keys())if(!people.some(peer=>peer.id===id))this.peerPolicies.delete(id);this.controlled=[...this.peerPolicies.values()].some(peer=>Number(peer.media_locks||0)!==0);this.direct?.setPeerPolicies?.([...this.peerPolicies.values()]);if(this.controlled)this.direct?.reconcile([]);this.musicReceiver?.retain(people.filter(peer=>peer.role==='robot'&&!(Number(peer.media_locks||0)&17)).map(peer=>peer.id))}
 mediaPeers(){return this.peerIDs.filter(id=>id!==this.id&&this.peerPolicies?.get(id)?.role!=='robot')}
 sendRoutes(force=false){
  if(!this.mainReady||this.ws?.readyState!==1)return;
  const value=JSON.stringify({type:'routes',direct:this.mediaPeers().filter(id=>this.direct?.isReady(id)).sort()});
  if(force||value!==this.routesSent){this.routesSent=value;this.ws.send(value)}
 }
 status(){if(!this.mainReady||this.closed)return;if((this.flow.videoPaused&&(this.relayStreams[1]||this.relayStreams[3]))||[...this.direct.links.values()].some(link=>link.ready&&link.videoPaused&&(this.direct.media[1]||this.direct.media[4]))){this.onStatus('网络拥挤，已暂缓画面，优先保障通话');return}const count=this.mediaPeers().length,direct=this.mediaPeers().filter(id=>this.direct?.isReady(id)).length;
  if(!direct&&this.udpVoiceActive&&this.udpVoiceMode!=='tcp'){
   this.onStatus(this.udpVoiceMode==='mixed'?'本机到频道 · UDP 语音 · TCP 补齐':'本机到频道 · UDP 语音');return;
  }
  if(count&&this.mode==='relay'&&this.voiceWS?.readyState===1){this.onStatus('本机到频道 · TCP 语音');return}
  this.onStatus(!count?'已连接服务器 · 等待朋友加入':direct?`P2P 直连 ${direct} 人${direct<count?' · 其余服务器中转':''}`:this.mode==='relay'||this.controlled||count>7?'服务器中转模式 · 语音优先':'服务器中转 · 正在尝试 P2P 直连')}
 control(message){
  if(this.closed)return;
  if(message.type==='lanes'){
   this.sendRoutes(true);
   for(const request of this.requestedLiveQualities.values())this.ws.send(JSON.stringify({type:'signal',...request}));
  }
  if(message.type==='signal'&&this.peerIDs.includes(message.from))void this.signal(message.from,message.data).catch(()=>{});
  if(message.type==='peers'){this.setPeerPolicies(message.peers);this.reconcile(message.peers.map(p=>p.id));this.onPeers?.(message.peers)}
  if(message.type==='event')this.onEvent?.(message.event);
  if(message.type==='watch')this.onWatch?.(message.watch);
  if(message.type==='group-move')this.onMove?.(message.move);
  if(message.type==='pong'){this.sendRoutes();this.status()}
 }
 remote(id){const remote=super.remote(id);if(this.direct?.isReady(id))this.onRemote(id,this.direct.links.get(id).media);return remote}
 acceptsRelayFrom(id){return !this.direct?.isReady(id)}
 sendEncoded(stream,kind,chunk,config,tier,rate,liveQuality){if(this.mediaPeers().length>0&&this.mediaPeers().every(id=>this.direct?.isReady(id)))return;super.sendEncoded(stream,kind,chunk,config,tier,rate,liveQuality)}
 refreshRelay(){const revision=++this.relayRevision;this.relayQueue=this.relayQueue.catch(()=>{}).then(async()=>{if(this.closed||revision!==this.relayRevision)return;const peers=this.mediaPeers(),needed=peers.some(id=>!this.direct?.isReady(id));await super.setMedia(...(needed?this.relayStreams:[null,null,null,null]));if(needed){if(this.context.state==='suspended')await this.context.resume()}else if(!this.remotes.size&&this.context.state==='running')await this.context.suspend()});return this.relayQueue}
 /** @param {MediaStream|null} mic @param {MediaStream|null} screen @param {MediaStream|null} music @param {MediaStream|null} camera */
 async setMedia(mic,screen,music=null,camera=null){this.relayStreams=[mic,screen,music,camera];await Promise.all([this.refreshRelay(),this.direct.setMedia(mic,screen,music,camera)])}
 async signal(id,data){
  const view=liveViewRequest(data);
  if(view&&this.peerIDs.includes(id)){
   this.viewQualities.set(id,{...this.viewQualities.get(id),[view.stream]:view.quality});
   await this.direct.setQuality(view.quality,id,view.stream);
   this.relayQuality();return;
  }
  if(this.mode!=='relay'&&!this.controlled&&this.mediaPeers().length<=7&&this.mediaPeers().includes(id)){
   await this.direct.signal(id,data);
   const view=this.viewQualities.get(id);
   if(view)await Promise.all(Object.entries(view).map(([stream,quality])=>this.direct.setQuality(quality,id,stream)));
  }
 }
 relayQuality(){const values=this.mediaPeers().filter(id=>!this.direct.isReady(id)).map(id=>Number(this.viewQualities.get(id)?.screen||this.sourceQuality));super.setQuality(String(Math.min(Number(this.sourceQuality),Math.max(480,...values))))}
 setListeningQuality(value){super.setListeningQuality(value);this.direct?.setListeningQuality(value)}
 musicListeningStatus(peer){const link=this.direct?.links.get(peer);return link?.ready?(link.musicListeningStatus?{...link.musicListeningStatus,networkLevel:link.tuning?.stressed?2:0}:null):super.musicListeningStatus(peer)}
 async setQuality(value){this.sourceQuality=value;await this.direct.setQuality(value);this.relayQuality()}
 async requestQuality(id,value,stream='screen'){
  if(!validLiveQuality(stream,value)||!this.peerIDs.includes(id))return;
  const data=stream==='camera'?{viewCameraQuality:value}:{viewQuality:value};
  this.requestedLiveQualities.set(id+':'+stream,{target:id,data});
  if(this.ws?.readyState===1)this.ws.send(JSON.stringify({type:'signal',target:id,data}));else await this.relaySignal(id,data);
 }
 reconcile(ids){
  this.peerIDs=ids;for(const id of this.viewQualities.keys())if(!ids.includes(id))this.viewQualities.delete(id);
  for(const [key,request] of this.requestedLiveQualities)if(!ids.includes(request.target))this.requestedLiveQualities.delete(key);
  this.relayQuality();super.reconcile(ids);this.direct?.reconcile(this.mode!=='relay'&&!this.controlled&&this.mediaPeers().length<=7?this.mediaPeers():[]);this.sendRoutes();this.status();void this.refreshRelay().catch(()=>{})
 }
 peerMetrics(){return this.direct.metrics()}
 close(){this.closed=true;this.direct?.close();super.close()}
}
