// Build a small onset chart from low frequencies and changes in total energy.
// A spaced pulse fallback also makes quiet or drumless tracks playable.
export function echoChart(channels,rate,duration,difficulty='normal'){
 const step=Math.max(1,Math.floor(rate/6000));
 const window=Math.max(step,Math.floor(rate*.025));
 const energy=[],bassEnergy=[];
 // Combine channel energy so a beat on either side survives stereo phase differences.
 const lows=channels.map(()=>0),length=channels[0].length;
 for(let start=0;start<length;start+=window){
  let bass=0,wide=0,count=0;
  const end=Math.min(start+window,length);
  for(let channel=0;channel<channels.length;channel++){
   const samples=channels[channel];
   let low=lows[channel];
   for(let i=start;i<end;i+=step){
    const value=samples[i];
    low+=.14*(value-low);bass+=low*low;wide+=value*value;count++;
   }
   lows[channel]=low;
  }
  const bassLevel=Math.sqrt(bass/count);
  energy.push(bassLevel*.7+Math.sqrt(wide/count)*.3);
  bassEnergy.push(bassLevel);
 }
 const flux=energy.map((value,i)=>Math.max(0,value-(energy[Math.max(0,i-2)]||0)));
 const notes=[];
 for(let i=2;i<flux.length-1;i++){
  const at=i*window/rate;
  if(at<.7||at>duration-.35||at-(notes.at(-1)||0)<.26)continue;
  const prior=flux.slice(Math.max(0,i-18),i);
  const average=prior.reduce((sum,n)=>sum+n,0)/prior.length;
  if(flux[i]>.006&&flux[i]>average*2.1&&flux[i]>=flux[i-1]&&flux[i]>=flux[i+1])notes.push(at);
 }
 if(notes.length<Math.max(2,Math.floor(duration/5))){
  for(let at=.8;at<duration-.25;at+=.72)if(!notes.some(value=>Math.abs(value-at)<.4))notes.push(at);
  notes.sort((a,b)=>a-b);
 }
 const lanes=['up','left','down','right','left','up','right','down'];
 if(difficulty==='easy'){
  const weighted=notes.map(at=>{
   const i=Math.round(at*rate/window);
   return {at,strength:Math.max(0,bassEnergy[i]-bassEnergy[Math.max(0,i-2)])*.8+flux[i]*.2};
  }).sort((a,b)=>b.strength-a.strength);
  const main=[];
  for(const {at} of weighted)if(main.every(beat=>Math.abs(beat-at)>=.68))main.push(at);
  return main.sort((a,b)=>a-b).map((at,index)=>({at,lane:lanes[index%lanes.length]}));
 }
 const opposite={up:'down',left:'right',down:'up',right:'left'};
 const accents=notes.map(at=>flux[Math.round(at*rate/window)]||0);
 const sorted=[...accents].sort((a,b)=>a-b);
 const hard=difficulty==='hard';
 const strong=sorted[Math.floor(sorted.length*(hard?.48:.72))];
 const chordGap=hard?1.25:3.2,chordInterval=hard?5:10;
 let lastChord=-1;
 return notes.flatMap((at,index)=>{
  const lane=lanes[index%lanes.length];
  const note={at,lane};
  if(index>=4&&at-lastChord>=chordGap&&(strong>0&&accents[index]>=strong||index%chordInterval===chordInterval-1)){
   lastChord=at;
   return [note,{at,lane:opposite[lane]}];
  }
  return [note];
 });
}
