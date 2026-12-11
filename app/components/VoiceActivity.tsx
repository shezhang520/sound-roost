'use client';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {Mic,MicOff} from 'lucide-react';

type VoiceSource={id:string,stream:MediaStream};
type Meter={track:MediaStreamTrack,source:MediaStreamAudioSourceNode,analyser:AnalyserNode,frames:number,until:number};
const quiet:ReadonlySet<string>=new Set();
const Speaking=createContext(quiet);
export const useSpeakingPeers=()=>useContext(Speaking);

export function VoiceActivity({voices,children,companion=false,companionVisible=false}:{voices:VoiceSource[],children:ReactNode,companion?:boolean,companionVisible?:boolean}){
 const current=useRef(voices);current.current=voices;
 const allowMeter=companion?companionVisible:true;
 const presentation=useRef({allowMeter,companion});presentation.current={allowMeter,companion};
 const refresh=useRef<()=>void>(()=>{});
 const [speaking,setSpeaking]=useState(quiet);
 const enabled=voices.length>0;
 useEffect(()=>{
  if(!enabled||typeof AudioContext==='undefined')return;
  const meters=new Map<string,Meter>(),samples=new Float32Array(1024);
  let audio:AudioContext|undefined,timer:ReturnType<typeof setInterval>|undefined;
  const clear=()=>{
   clearInterval(timer);timer=undefined;
   for(const meter of meters.values())meter.source.disconnect();
   meters.clear();
   if(audio){void audio.close().catch(()=>{});audio=undefined}
  };
  function sample(){
   const active=new Set<string>(),live=new Set<string>(),now=performance.now();
   if(!audio||audio.state!=='running')return;
   for(const {id,stream} of current.current){
    const track=stream.getAudioTracks()[0];
    if(!track||track.readyState!=='live'||track.muted||!track.enabled)continue;
    live.add(id);
    let meter=meters.get(id);
    if(meter?.track!==track){
     meter?.source.disconnect();
     const analyser=audio.createAnalyser();analyser.fftSize=samples.length;
     let source:MediaStreamAudioSourceNode;
     try{source=audio.createMediaStreamSource(new MediaStream([track]))}catch{continue}
     source.connect(analyser);
     meter={track,source,analyser,frames:0,until:0};meters.set(id,meter);
    }
    meter.analyser.getFloatTimeDomainData(samples);
    let energy=0,peak=0;
    for(const value of samples){const power=value*value;energy+=power;peak=Math.max(peak,power)}
    const average=energy/samples.length;
    meter.frames=average>.000018&&peak<average*42?Math.min(2,meter.frames+1):0;
    if(meter.frames===2)meter.until=now+245;
    if(meter.until>now)active.add(id);
   }
   for(const [id,meter] of meters)if(!live.has(id)){meter.source.disconnect();meters.delete(id)}
   setSpeaking(previous=>previous.size===active.size&&[...active].every(id=>previous.has(id))?previous:active);
  }
  function resume(){if(audio?.state==='suspended')void audio.resume().catch(()=>{})}
  function visibility(){
   const view=presentation.current;
   if(!view.allowMeter||document.hidden&&!view.companion){clear();setSpeaking(quiet);return}
   if(audio)return;
   try{audio=new AudioContext({latencyHint:'interactive'});resume();timer=setInterval(sample,60)}catch{}
  }
  refresh.current=visibility;
  visibility();document.addEventListener('visibilitychange',visibility);window.addEventListener('pointerdown',resume,true);
  return()=>{refresh.current=()=>{};document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pointerdown',resume,true);clear();setSpeaking(quiet)};
 },[enabled]);
 useEffect(()=>refresh.current(),[companion,allowMeter]);
 return <Speaking.Provider value={enabled?speaking:quiet}>{children}</Speaking.Provider>;
}

export function MicrophoneIcon({peer,enabled,size}:{peer?:string|null,enabled:boolean,size:number}){
 const speaking=useContext(Speaking),active=enabled&&!!peer&&speaking.has(peer);
 return <span className="mic-activity" data-speaking={active?'true':undefined} aria-hidden="true">
  {enabled?<Mic size={size}/>:<MicOff size={size}/>}<i/><b/>
 </span>;
}
