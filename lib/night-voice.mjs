let sharedContext;
let users=0;

export function createNightVoiceNodes(context, source){
 const gain=context.createGain();
 // Preserve the selected gain for quiet samples and soften loud peaks.
 const ceiling=context.createWaveShaper();
 const curve=new Float32Array(1025);
 for(let i=0;i<curve.length;i++){
  const sample=i/512-1,magnitude=Math.abs(sample);
  curve[i]=magnitude<=.6?sample:Math.sign(sample)*(.6+.2*(1-Math.exp(-5*(magnitude-.6))));
 }
 ceiling.curve=curve;
 source.connect(gain).connect(ceiling);
 return {gain,output:ceiling,disconnect(){source.disconnect();gain.disconnect();ceiling.disconnect();}};
}

export function openNightVoice(stream){
 const context=sharedContext??=new AudioContext({latencyHint:'interactive'});
 const source=context.createMediaStreamSource(stream);
 const destination=context.createMediaStreamDestination();
 const graph=createNightVoiceNodes(context,source);
 graph.output.connect(destination);
 users++;
 return {context,stream:destination.stream,setGain(value){
  graph.gain.gain.setTargetAtTime(Math.max(1,Math.min(10,value)),context.currentTime,.012);
 },close(){
  graph.disconnect();
  destination.stream.getTracks().forEach(track=>track.stop());
  if(--users===0){sharedContext=undefined;void context.close().catch(()=>{});}
 }};
}
