type Point={x:number;y:number;at:number};
type Edge='up'|'left'|'down'|'right';
const depth=.905,vanishY=.61;

export function echoTunnelBackground(){
 const hand=new Path2D('M5 13V4a1.55 1.55 0 0 1 3.1 0v6.1h.6V8.5a1.4 1.4 0 0 1 2.8 0v1.3h.6V9a1.35 1.35 0 0 1 2.7 0v1.4h.6v-.2a1.3 1.3 0 0 1 2.6 0v4c0 3.9-2.1 6.8-5.7 6.8h-2.1c-1.8 0-3.1-.9-4.1-2.1L2 14a1.45 1.45 0 0 1 2-2.1z');
 const background=document.createElement('canvas');
 const layer=background.getContext('2d')!;
 const history:Point[]=[];
 const pulses:{edge:Edge;at:number}[]=[];
 let leaveAt=-Infinity,lastPointerPulse=-Infinity;
 function pulse(edge:Edge,at=performance.now()){
  if(pulses.length===10)pulses.shift();
  pulses.push({edge,at});
 }
 function move(x:number,y:number){
  const at=performance.now();
  if(leaveAt!==Infinity)history.length=0;
  leaveAt=Infinity;
  const previous=history.at(-1);
  if(y<.4&&(!previous||previous.y-y>.008||previous.y>=.4)&&at-lastPointerPulse>125){pulse('up',at);lastPointerPulse=at}
  history.push({x,y,at});
  while(history.length>1&&history[1].at<at-640)history.shift();
 }
 function leave(){leaveAt=performance.now()}
 function cache(w:number,h:number){
  background.width=w;background.height=h;
  const cx=w/2,cy=h*vanishY;
  layer.fillStyle='#08100d';layer.fillRect(0,0,w,h);
  for(let i=0;i<48;i++){
   const s=depth**i,width=w*.962*s,height=h*.9*s;
   const x=cx+(w*.019-cx)*s,y=cy+(h*.055-cy)*s;
   const bar=Math.max(1,Math.min(38,h*.048)*s),intensity=(i/47)**1.8;
   layer.beginPath();layer.roundRect(x,y,width,height,5*s);
   layer.fillStyle=`rgb(${15-intensity*8} ${25+intensity*82} ${21+intensity*45})`;
   layer.fill();layer.lineWidth=Math.max(.6,1.15*s);
   layer.strokeStyle=`rgba(124,221,160,${.23+intensity*.54})`;layer.stroke();
   layer.fillStyle=`rgba(103,163,127,${.12+intensity*.31})`;
   layer.fillRect(x+1,y+1,width-2,bar);
   layer.fillRect(x+1,y+bar,width-2,Math.max(.6,s));
   const mark=bar*.28;
   layer.fillStyle=`rgba(212,255,232,${.52+intensity*.32})`;
   layer.fillRect(x+bar*.46,y+bar*.39,mark,mark);
   layer.fillRect(x+bar*1.02,y+bar*.47,bar*1.35,Math.max(.75,bar*.16));
   layer.fillRect(x+width-bar*.63,y+bar*.45,mark,mark*.66);
   layer.fillRect(x+bar*.53,y+height-bar*.72,mark*1.35,mark*1.35);
   layer.fillRect(x+bar*1.11,y+height-bar*.58,bar*1.1,Math.max(.75,bar*.13));
  }
  const glow=layer.createRadialGradient(cx,cy,0,cx,cy,Math.max(1,Math.min(w,h)*.42));
  glow.addColorStop(0,'#ecfff5');glow.addColorStop(.033,'#86ffc0');glow.addColorStop(.105,'#05e77eab');
  glow.addColorStop(.35,'#00d88055');glow.addColorStop(1,'#00bb7100');
  layer.fillStyle=glow;layer.fillRect(0,0,w,h);
 }
 function draw(g:CanvasRenderingContext2D,w:number,h:number,stamp:number,reduced:boolean){
  if(w<4||h<4)return;
  if(background.width!==w||background.height!==h)cache(w,h);
  g.drawImage(background,0,0);
  const cx=w/2,cy=h*vanishY;
  while(pulses.length&&stamp-pulses[0].at>720)pulses.shift();
  for(const {edge,at} of pulses){
   const progress=Math.max(0,(stamp-at)/720);
   g.save();g.globalCompositeOperation='screen';
   for(let trail=3;trail>=0;trail--){
    const step=progress-trail*.043;if(step<0)continue;
    const scale=reduced ? .82 : depth**(step*35);
    const x=cx+(w*.019-cx)*scale,y=cy+(h*.055-cy)*scale,width=w*.962*scale,height=h*.9*scale;
    const right=x+width,bottom=y+height;
    g.globalAlpha=(1-progress)*(1-trail*.24)*(reduced ? .22 : .72);
    g.strokeStyle='#c9ffb1';g.shadowColor='#99ff9b';g.shadowBlur=18;g.lineWidth=Math.max(1.1,3.7*scale);g.beginPath();
    if(edge==='up'||edge==='down'){
     const row=edge==='up'?y:bottom;g.moveTo(x,row);g.lineTo(right,row);
    }else{
     const column=edge==='left'?x:right;g.moveTo(column,y);g.lineTo(column,bottom);
    }
    g.stroke();
   }
   g.restore();
  }
  const front=history.at(-1),opacity=Math.max(0,Math.min(1,1-(stamp-leaveAt)/290));
  if(!front||!opacity)return;
  const x=front.x*w,y=front.y*h;
  const light=g.createRadialGradient(x,y,0,x,y,Math.min(w,h)*.23);
  light.addColorStop(0,'#a3ffba42');light.addColorStop(.42,'#57ffa728');light.addColorStop(1,'#30e98700');
  g.save();g.globalAlpha=opacity;g.fillStyle=light;g.fillRect(0,0,w,h);
  let index=0;
  // Feedback reflects the earlier cursor position one layer deeper on each pass.
  for(let i=19;i>=1;i--){
   const sampleAt=stamp-i*22;
   while(index+1<history.length&&history[index+1].at<sampleAt)index++;
   const older=history[index],newer=history[index+1]||older;
   const mix=Math.max(0,Math.min(1,(sampleAt-older.at)/Math.max(1,newer.at-older.at)));
   const px=reduced?front.x:older.x+(newer.x-older.x)*mix;
   const py=reduced?front.y:older.y+(newer.y-older.y)*mix;
   const scale=depth**i;
   g.save();g.translate(cx+(px*w-cx)*scale,cy+(py*h-cy)*scale);g.scale(scale,scale);
   g.globalAlpha=opacity*(.9-i*.027);g.fillStyle='#ebfff2';g.strokeStyle='#26493b';g.lineWidth=1.1;
   g.translate(-6,-3);g.stroke(hand);g.fill(hand);g.restore();
  }
  g.restore();
 }
 return {draw,move,leave,pulse};
}
