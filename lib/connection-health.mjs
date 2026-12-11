// Measure growth above a route's own baseline. A stable overseas route is not congestion.
export function connectionSample(previous={},rtt,now=Date.now()){
 if(!Number.isFinite(rtt)||rtt<0||rtt>15000)return previous;
 const samples=[...(previous.samples||[]).filter(s=>now-s.at<120000),{at:now,rtt}].slice(-64);
 const baseline=Math.min(...samples.map(s=>s.rtt)),excess=Math.max(0,rtt-baseline);
 const variation=previous.rtt===undefined?0:Math.abs(rtt-previous.rtt);
 const jitter=(previous.jitter||0)*.7+variation*.3;
 const measured=excess>160||jitter>85?3:excess>80||jitter>45?2:excess>35||jitter>22?1:0;
 const holdUntil=measured?now+10000:previous.holdUntil||0;
 const level=measured?Math.max(measured,now<(previous.holdUntil||0)?previous.level||0:0):now<holdUntil?previous.level||0:0;
 return{samples,baseline,rtt,jitter,level,holdUntil,at:now};
}

export function recentConnectionLevel(state,now=Date.now()){
 return state&&now-state.at<6000?state.level||0:0;
}

// One late ping shouldn't redraw the latency indicator. Two consecutive
// samples on a changed route replace the median normally.
export function displayLatency(samples,rtt){
 if(!Number.isFinite(rtt)||rtt<0||rtt>15000)return null;
 samples.push(Math.round(rtt));
 if(samples.length>3)samples.shift();
 return [...samples].sort((a,b)=>a-b)[Math.floor((samples.length-1)/2)];
}
