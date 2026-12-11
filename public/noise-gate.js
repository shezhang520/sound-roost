const profiles={
 low:{threshold:.004,ratio:.65,crest:14,idle:.30,click:.24,speechClick:.66,wet:.76,speechWet:.48},
 medium:{threshold:.0055,ratio:.55,crest:10,idle:.19,click:.13,speechClick:.46,wet:.94,speechWet:.70},
 high:{threshold:.007,ratio:.48,crest:8,idle:.13,click:.09,speechClick:.34,wet:.98,speechWet:.84},
};
const frameSize=480,pcmScale=32768,delayFrames=3;

// The fixed Jitsi 0.2.1 synchronous WASM binary exports the RNNoise C API
// and Emscripten's two memory helpers. Each capture owns one instance.
function initRNNoise(module){
 let memory;
 const {exports}=new WebAssembly.Instance(module,{a:{
  a:size=>{try{const pages=Math.ceil((size-memory.buffer.byteLength)/65536);if(pages>0)memory.grow(pages);return 1}catch{return 0}},
  b:(destination,source,length)=>new Uint8Array(memory.buffer).copyWithin(destination,source,source+length),
 }});
 const {c,d:initialize,e:allocate,f:free,h:create,i:destroy,j:denoise}=exports;
 memory=c;initialize();
 const pointer=allocate(frameSize*4),state=create(0);
 if(!pointer||!state)throw Error('Unable to initialize RNNoise');
 let pcm=new Float32Array(memory.buffer,pointer,frameSize);
 return {
  process(input){
   for(let i=0;i<frameSize;i++)pcm[i]=input[i]*pcmScale;
   const probability=denoise(state,pointer,pointer);
   if(!Number.isFinite(probability))throw Error('Invalid RNNoise result');
   if(pcm.buffer!==memory.buffer)pcm=new Float32Array(memory.buffer,pointer,frameSize);
   return {pcm,probability};
  },
  close(){destroy(state);free(pointer)},
 };
}

class TongpinNoiseGate extends AudioWorkletProcessor{
 constructor(options){
  super();
  this.level=options.processorOptions?.level||'medium';
  this.gain=.3;
  this.floor=.001;
  this.low=0;
  this.envelope=0;
  this.speech=0;
  this.sustained=0;
  this.click=0;
  this.voiceLevel=0;
  this.voicedFrames=0;
  this.voiceGain=1;
  this.split=1-Math.exp(-2*Math.PI*1750/sampleRate);
  this.attack=1-Math.exp(-1/(sampleRate*.002));
  this.release=1-Math.exp(-1/(sampleRate*.045));
  this.aligned=options.processorOptions?.aligned&&sampleRate===48000;
  if(this.aligned){
   this.dry=new Float32Array(frameSize*delayFrames);
   this.fallback=new Float32Array(frameSize*delayFrames);
   this.speechLift=new Float32Array(frameSize*delayFrames).fill(1);
   this.rnInput=new Float32Array(frameSize);
   this.rnOutput=new Float32Array(frameSize);
   this.index=0;this.frameAt=0;this.modelFrames=0;this.modelMix=0;this.wet=0;this.speechProbability=0;this.compensation=1;this.previousLift=1;
  }
  this.port.onmessage=({data})=>{
   if(this.aligned&&data?.model&&!this.model){
    try{this.model=initRNNoise(data.model);this.port.postMessage({rnnoise:true})}
    catch{this.port.postMessage({rnnoise:false})}
   }
   if(data?.useFallback&&this.model)this.stopModel();
   if(data?.level==='off'||Object.hasOwn(profiles,data?.level)){
    if(this.level==='off'){
     this.low=this.envelope=this.speech=this.sustained=0;
     this.gain=.3;
     this.voiceLevel=this.voicedFrames=0;
     this.voiceGain=1;
    }
    this.level=data.level;
    this.click=0;
   }
  };
 }
 stopModel(){
  try{this.model?.close()}catch{}
  this.model=null;this.port.postMessage({rnnoise:false});
 }
 process(inputs,outputs){
  const input=inputs[0]?.[0],output=outputs[0]?.[0];
  if(!output)return true;
  if(!input){output.fill(0);return true}
  this.gate(input,output);
  if(this.aligned)this.enhance(input,output);
  return true;
 }
 enhance(input,output){
  const profile=profiles[this.level];
  const lift=profile?this.voiceGain:1,liftStep=(lift-this.previousLift)/output.length;
  for(let i=0;i<output.length;i++){
   const index=this.index,frameAt=this.frameAt;
   const fallback=this.fallback[index];
   const wantsModel=!!profile&&!!this.model&&this.modelFrames>2;
   this.modelMix+=((wantsModel?1:0)-this.modelMix)*.003;
   this.fallback[index]=output[i];this.dry[index]=this.rnInput[frameAt]=input[i];
   this.speechLift[index]=this.previousLift+liftStep*(i+1);
   output[i]=fallback+(this.rnOutput[frameAt]-fallback)*this.modelMix;
   this.index=(index+1)%this.dry.length;
   this.frameAt=frameAt+1;
   if(this.frameAt!==frameSize)continue;
   this.frameAt=0;
   if(!this.model||!profile)continue;
   try{
    const {pcm,probability}=this.model.process(this.rnInput);
    this.modelFrames++;
    this.renderFrame(pcm,probability,profile);
   }catch{this.stopModel()}
  }
  this.previousLift=lift;
 }
 renderFrame(pcm,probability,profile){
  let inputPower=0,cleanPower=0;
  for(let i=0;i<frameSize;i++){
   const dry=this.dry[this.index+i],clean=pcm[i]/pcmScale;
   inputPower+=dry*dry;cleanPower+=clean*clean;
  }
  if(!Number.isFinite(cleanPower))throw Error('Invalid RNNoise output');
  // Preserve some of the aligned original voice during speech. A bounded,
  // smoothed gain can recover quiet syllables without amplifying idle noise.
  const confidence=this.speechProbability;
  this.speechProbability=probability;
  const speech=Math.max(0,Math.min(1,(confidence-.12)/.53));
  const gain=speech>.4?Math.max(1,Math.min(1.45,Math.sqrt((inputPower+.00001)/(cleanPower+.00001)))):1;
  const target=profile.wet+(profile.speechWet-profile.wet)*speech;
  const wetStep=(target-this.wet)*.37/frameSize,gainStep=(gain-this.compensation)*.23/frameSize;
  for(let i=0;i<frameSize;i++){
   const dry=this.dry[this.index+i],clean=pcm[i]/pcmScale;
   this.wet+=wetStep;this.compensation+=gainStep;
   this.rnOutput[i]=(dry+(clean*this.compensation-dry)*this.wet)*this.speechLift[this.index+i];
  }
 }
 gate(input,output){
  const profile=profiles[this.level];
  if(!profile){output.set(input);return}

  const previousLow=this.low,frames=input.length;
  let low=previousLow,power=0,bodyPower=0,edgePower=0,peak=0,edgePeak=0;
  for(const sample of input){
   low+=(sample-low)*this.split;
   const edge=sample-low,square=sample*sample,edgeSquare=edge*edge;
   power+=square;bodyPower+=low*low;edgePower+=edgeSquare;
   if(square>peak)peak=square;
   if(edgeSquare>edgePeak)edgePeak=edgeSquare;
  }
  this.low=low;
  const rms=Math.sqrt(power/frames),threshold=Math.max(profile.threshold,this.floor*1.8);
  // Short bright peaks must not open the speech gate. Sustained sounds and
  // a speech hangover keep quiet starts, consonants and syllable tails audible.
  const isolatedImpulse=rms>Math.max(threshold,this.envelope*1.35)&&edgePower>power*profile.ratio&&peak*frames>power*profile.crest;
  const mixedImpulse=this.speech>0&&edgePeak*frames>edgePower*profile.crest*1.5&&edgePeak*frames>power*profile.crest*.7;
  const impulse=isolatedImpulse||mixedImpulse;
  this.click=impulse?sampleRate*.009:Math.max(0,this.click-frames);
  this.envelope+=(Math.min(rms,Math.max(threshold,this.envelope)*2)-this.envelope)*.1;
  this.speech=Math.max(0,this.speech-frames);
  this.sustained=rms>=threshold&&!this.click?this.sustained+frames:0;
  if(rms>=threshold&&!this.click&&(bodyPower>power*.24||this.sustained>=sampleRate*.008))this.speech=sampleRate*.18;
  if(!this.speech&&!this.click&&rms<threshold)this.floor+=(Math.min(rms,profile.threshold*.7)-this.floor)*.003;
  const target=this.speech?1:profile.idle;
  const smoothing=target>this.gain?this.attack:this.release;
  const edgeGain=this.click?(this.speech?profile.speechClick:profile.click):1;
  // Lift quiet, sustained speech by at most 4.6 dB. Isolated clicks and the
  // noise floor do not drive the gain; the manual gain and limiter come after it.
  const voiced=rms>=Math.max(.014,threshold*2)&&bodyPower>power*.35&&!this.click;
  if(voiced){
   this.voicedFrames=Math.min(sampleRate*.16,this.voicedFrames+frames);
   const weight=1-Math.exp(-frames/(sampleRate*.22));
   this.voiceLevel=this.voiceLevel?this.voiceLevel+(power/frames-this.voiceLevel)*weight:power/frames;
  }else if(!this.speech){
   this.voiceLevel=this.voicedFrames=0;
  }else this.voicedFrames=Math.max(0,this.voicedFrames-frames*.5);
  const lift=this.voicedFrames>=sampleRate*.075?Math.max(1,Math.min(1.7,.050/Math.sqrt(this.voiceLevel))):1;
  const liftStart=this.voiceGain;
  this.voiceGain+=(lift-liftStart)*(1-Math.exp(-frames/(sampleRate*(lift>liftStart?.16:.08))));
  const liftStep=(this.voiceGain-liftStart)/frames;
  // During speech reduce the bright click component, leaving the voice body.
  // This uses the current worklet block without adding a lookahead buffer.
  low=previousLow;
  for(let i=0;i<output.length;i++){
   const sample=input[i]||0;
   this.gain+=(target-this.gain)*smoothing;
   const boost=liftStart+liftStep*(i+1);
   if(edgeGain===1){output[i]=sample*this.gain*boost;continue}
   low+=(sample-low)*this.split;
   output[i]=(low*boost+(sample-low)*edgeGain)*this.gain;
  }
 }
}
registerProcessor('tongpin-noise-gate',TongpinNoiseGate);
