export type RemoteMedia={video:MediaStream,audio:MediaStream,music?:MediaStream,camera?:MediaStream,system?:MediaStream};
type Link={pc:RTCPeerConnection,making:boolean,ignore:boolean,answerPending:boolean,polite:boolean,pending:RTCIceCandidateInit[],senders:RTCRtpSender[],media:RemoteMedia};
export class RoomRTC{
 links=new Map<string,Link>(); mic:MediaStream|null=null; screen:MediaStream|null=null; camera:MediaStream|null=null; closed=false;
 constructor(public id:string,public iceServers:RTCIceServer[],public send:(to:string,data:unknown)=>Promise<unknown>,public onRemote:(id:string,media:RemoteMedia|null)=>void,public onStatus:(status:string)=>void){}
 ensure(id:string){
  if(this.links.has(id))return this.links.get(id)!;
  const pc=new RTCPeerConnection({iceServers:this.iceServers,bundlePolicy:'max-bundle'});
  const trans=[pc.addTransceiver('audio',{direction:'sendrecv'}),pc.addTransceiver('video',{direction:'sendrecv'}),pc.addTransceiver('audio',{direction:'sendrecv'}),pc.addTransceiver('video',{direction:'sendrecv'})];
  const link:Link={pc,making:false,ignore:false,answerPending:false,polite:this.id>id,pending:[],senders:trans.map(t=>t.sender),media:{video:new MediaStream(),audio:new MediaStream(),camera:new MediaStream(),system:new MediaStream()}};
  this.links.set(id,link);
  void this.applyTracks(link);
  pc.onicecandidate=e=>{if(e.candidate)void this.send(id,{candidate:e.candidate.toJSON()}).catch(()=>this.onStatus('连接信令发送失败，正在重试'))};
  pc.ontrack=e=>{
   const slot=pc.getTransceivers().indexOf(e.transceiver),stream=slot===3?link.media.camera!:slot===2?link.media.system!:slot===1?link.media.video:link.media.audio;
   if(!stream.getTracks().find(t=>t.id===e.track.id))stream.addTrack(e.track);
   this.onRemote(id,link.media);
   e.track.onunmute=()=>this.onRemote(id,link.media);
  };
  pc.onnegotiationneeded=async()=>{try{link.making=true;await pc.setLocalDescription();await this.send(id,{description:pc.localDescription})}catch{if(!this.closed)this.onStatus('连接暂未建立，请稍后重试')}finally{link.making=false}};
  pc.onconnectionstatechange=()=>{
   if(pc.connectionState==='failed'){this.onStatus('连接失败：可在连接设置中配置 TURN 中转');}
   if(pc.connectionState==='connected')this.onStatus('已建立点对点连接');
  };
  pc.oniceconnectionstatechange=()=>{if(pc.iceConnectionState==='failed')pc.restartIce()};
  return link;
 }
 async signal(id:string,data:{description?:RTCSessionDescriptionInit,candidate?:RTCIceCandidateInit}){
  const link=this.ensure(id),pc=link.pc;
  if(data.description){
   const d=data.description,ready=!link.making&&(pc.signalingState==='stable'||link.answerPending);
   link.ignore=!link.polite&&d.type==='offer'&&!ready;
   if(link.ignore)return;
   link.answerPending=d.type==='answer';
   try{await pc.setRemoteDescription(d)}finally{link.answerPending=false}
   for(const c of link.pending)await pc.addIceCandidate(c).catch(()=>{});
   link.pending=[];
   if(d.type==='offer'){await pc.setLocalDescription();await this.send(id,{description:pc.localDescription})}
  }else if(data.candidate){
   if(link.ignore)return;
   if(pc.remoteDescription)await pc.addIceCandidate(data.candidate);else link.pending.push(data.candidate);
  }
 }
 async applyTracks(link:Link){
  const tracks=[this.mic?.getAudioTracks()[0]||null,this.screen?.getVideoTracks()[0]||null,this.screen?.getAudioTracks()[0]||null,this.camera?.getVideoTracks()[0]||null];
  await Promise.all(link.senders.map((s,i)=>s.replaceTrack(tracks[i])));
  if(tracks[1]){
   try{const p=link.senders[1].getParameters();p.encodings=p.encodings?.length?p.encodings:[{}];p.encodings[0].maxBitrate=3500000;p.encodings[0].maxFramerate=30;await link.senders[1].setParameters(p)}catch{}
  }
 }
 async setMedia(mic:MediaStream|null,screen:MediaStream|null,camera:MediaStream|null=null){this.mic=mic;this.screen=screen;this.camera=camera;await Promise.all([...this.links.values()].map(l=>this.applyTracks(l)))}
 reconcile(ids:string[]){for(const id of ids)if(id!==this.id)this.ensure(id);for(const [id,l]of this.links)if(!ids.includes(id)){l.pc.close();this.links.delete(id);this.onRemote(id,null)}}
 async latency(){const values:number[]=[];for(const l of this.links.values()){const stats=await l.pc.getStats();stats.forEach(s=>{if(s.type==='candidate-pair'&&s.state==='succeeded'&&s.nominated&&typeof s.currentRoundTripTime==='number')values.push(s.currentRoundTripTime*1000)})}return values.length?Math.round(Math.max(...values)):null}
 close(){this.closed=true;for(const l of this.links.values())l.pc.close();this.links.clear()}
}

