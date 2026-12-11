import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {strToU8,zipSync} from 'fflate';
import {companionSkinFormat,weatherAnimationKinds,weatherAnimationFile} from '../lib/companion-weather.mjs';

const library=path.resolve('../outputs/同频桌宠皮肤');
const publicWeather=path.resolve('public/companion-weather');
const edge=64;
const steps=[0,2,3,1];
const colors={
 gold:'#ffd779', cream:'#fff1b2', moon:'#cbd2ff', slate:'#7784b0', gray:'#9db2ca', pale:'#dceaf2',
 rain:'#80bbef', ice:'#abdff7', snow:'#e6f7ff', mint:'#a4dfc4', leaf:'#d4e489',
};
const inks=new Map();

function box(frame,x,y,width,height,color){
 if(!inks.has(color))inks.set(color,Buffer.from(color.slice(1)+'ff','hex'));
 const ink=inks.get(color);
 for(let py=Math.max(0,y);py<Math.min(edge,y+height);py++){
  for(let px=Math.max(0,x);px<Math.min(edge,x+width);px++)ink.copy(frame,(py*edge+px)*4);
 }
}
function cross(frame,x,y,color,size=1){
 box(frame,x-size,y,size*2+1,1,color);
 box(frame,x,y-size,1,size*2+1,color);
}
function cloud(frame,x,y,night=false){
 const shade=night?colors.slate:colors.gray;
 const light=night?colors.moon:colors.pale;
 box(frame,x+4,y+4,21,5,shade);
 box(frame,x+2,y+5,22,3,shade);
 box(frame,x+6,y+2,8,5,light);
 box(frame,x+9,y,5,3,light);
 box(frame,x+14,y+3,7,3,light);
 box(frame,x+7,y+5,12,1,light);
}
function moon(frame,x,y){
 box(frame,x,y,4,10,colors.slate);
 box(frame,x+2,y+8,10,4,colors.slate);
 box(frame,x+2,y+1,2,8,colors.moon);
 box(frame,x+4,y+6,3,4,colors.moon);
 box(frame,x+7,y+8,5,2,colors.moon);
}
function sun(frame,x,y){
 cross(frame,x,y,colors.gold,7);
 box(frame,x-3,y-4,7,9,colors.gold);
 box(frame,x-4,y-3,9,7,colors.gold);
 box(frame,x-2,y-2,5,5,colors.cream);
}
function umbrella(frame,x,y,skin,shake){
 const [dark,mid,light]=skin.umbrella;
 box(frame,x+18,y+9,2,27,dark);
 box(frame,x+18,y+10,1,21,light);
 box(frame,x+15,y+34,4,2,dark);
 box(frame,x+13,y+32,2,3,dark);
 box(frame,x+16,y-1,5,2,dark);
 box(frame,x+10,y+1,17,2,dark);
 box(frame,x+5,y+3,27,2,dark);
 box(frame,x+1,y+5,35,5,dark);
 box(frame,x+8,y+3,22,2,mid);
 box(frame,x+4,y+5,29,3,mid);
 box(frame,x+12,y+4,10,2,light);
 box(frame,x+7,y+6,2,2,light);
 if(shake)box(frame,x+32,y+11,1,3,colors.ice);
}
function scarf(frame,x,y,skin,reach){
 const [dark,light]=skin.scarf;
 const width=skin.smile?18:13;
 box(frame,x,y,width,4,dark);
 box(frame,x,y,reach>0?width+reach:width,2,light);
 box(frame,x+2,y+3,4,4+(reach===0?3:0),dark);
 box(frame,x+3,y+3,1,4,light);
}
function bolt(frame,x,y){
 box(frame,x+3,y,4,2,colors.gold);
 box(frame,x+2,y+2,3,2,colors.gold);
 box(frame,x+1,y+4,6,2,colors.cream);
 box(frame,x+3,y+6,3,2,colors.gold);
 box(frame,x+2,y+8,2,2,colors.gold);
 box(frame,x+1,y+10,1,2,colors.gold);
}
function drops(frame,index,mode){
 const count=mode==='drizzle'?6:10;
 for(let k=0;k<count;k++){
  const x=k%2?51+Math.floor(k/2)*2:3+Math.floor(k/2)*2;
  const y=13+(k*11+index*(mode==='storm'?8:5))%42;
  if(mode==='sleet'&&k%2){
   cross(frame,x-1,y,colors.snow);
  }else if(mode==='hail'){
   box(frame,x,y,3,2,colors.ice);
   box(frame,x+1,y-1,2,1,colors.snow);
  }else{
   box(frame,x,y,1,mode==='drizzle'?2:4,colors.rain);
   if(mode!=='drizzle')box(frame,x-1,y+3,1,2,colors.ice);
  }
 }
}
function wind(frame,index){
 for(let k=0;k<4;k++){
  const x=3+(index*9+k*13)%46;
  const y=[9,18,48,58][k];
  box(frame,x,y,10+(k%2)*5,1,colors.mint);
  box(frame,x+3,y+2,5,1,colors.mint);
 }
 const leafX=11+(index*13)%40,leafY=21-index*3;
 box(frame,leafX,leafY,4,2,colors.leaf);
 box(frame,leafX+2,leafY+1,3,2,colors.leaf);
}
async function pose(file,row,column,scale){
 const tile=await sharp(file).extract({left:column*256,top:row*256,width:256,height:256}).png().toBuffer();
 const {data,info}=await sharp(tile).trim({background:'#00000000',threshold:25})
  .resize(scale,scale,{fit:'inside',kernel:'nearest'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 return {data,width:info.width,height:info.height};
}
function draw(frame,pose,x,bottom){
 const left=x-Math.floor(pose.width/2),top=bottom-pose.height;
 for(let y=0;y<pose.height;y++){
  for(let i=0;i<pose.width;i++){
   const source=(y*pose.width+i)*4,tx=left+i,ty=top+y;
   if(pose.data[source+3]<80||tx<0||ty<0||tx>=edge||ty>=edge)continue;
   const at=(ty*edge+tx)*4;
   pose.data.copy(frame,at,source,source+3);
   frame[at+3]=255;
  }
 }
}
function weatherFrame(kind,skin,poses,index){
 const frame=Buffer.alloc(edge*edge*4);
 const [awake,curious,asleep,expressive]=poses;
 const step=steps[index];
 let x=32,bottom=61,current=awake[index];

 switch(kind){
  case 'moon':
   moon(frame,44+step,5);
   cross(frame,16+step,10-index%2,colors.moon);
   if(index%2)cross(frame,59,21,colors.cream);
   bottom=61+index%2;current=asleep[index];
   break;
  case 'partly':
   sun(frame,41+step,10);
   cloud(frame,37-step,11);
   x=30+index%2;bottom=61-step;current=expressive[index];
   break;
  case 'partly-night':
   moon(frame,44,4);
   cloud(frame,32+step,13,true);
   cross(frame,9+step,13,colors.moon);
   x=32-index%2;current=curious[index];
   break;
  case 'fog':
   cloud(frame,3+step,12);
   box(frame,37-step,20,23,2,colors.gray);
   x=29+step;current=curious[index];
   break;
  case 'rime':
   cloud(frame,32-step,10,true);
   for(let k=0;k<5;k++)cross(frame,7+k*10,58+(k+index)%3,colors.ice);
   x=32+index%2;bottom=60;current=curious[index];
   break;
  case 'drizzle':
   cloud(frame,4+step,10);
   drops(frame,index,kind);bottom=61-index%2;current=curious[index];
   break;
  case 'freezing-rain':
   cloud(frame,33,7,true);
   drops(frame,index,kind);x=31+index%2;current=asleep[[0,2,3,1][index]];
   break;
  case 'sleet':
   drops(frame,index,kind);bottom=62-index%2;current=curious[index];
   break;
  case 'storm':
   cloud(frame,1+step,8,true);
   drops(frame,index,kind);x=32+(index===2?2:0);bottom=61+index%2;current=expressive[[1,2,0,3][index]];
   break;
  case 'hail':
   cloud(frame,37-step,7,true);
   drops(frame,index,kind);x=32-index%2;bottom=62;current=expressive[[2,1,2,0][index]];
   break;
  case 'wind':
   wind(frame,index);x=30+step;bottom=61+index%2;current=curious[[1,2,0,3][index]];
   break;
 }
 draw(frame,current,x,bottom);
 const neck=skin.smile?50:43;
 switch(kind){
  case 'fog':
   box(frame,2+step,52,23,2,colors.gray);box(frame,12-step,56,25,2,colors.pale);
   box(frame,34+step,60,22,1,colors.gray);
   break;
  case 'rime':
   for(let k=0;k<6;k++)cross(frame,10+k*8,60+(index+k)%2,colors.snow);
   if(index%2)cross(frame,47,49,colors.snow);
   break;
  case 'drizzle':
   box(frame,34+step,60,12-step,1,colors.rain);
   if(index%2)cross(frame,55,15+step,colors.ice);
   break;
  case 'freezing-rain':
   scarf(frame,x-7,neck,skin,0);
   for(let k=0;k<4;k++)box(frame,25+4*k,neck+3,1,2+(k+index)%3,colors.ice);
   cross(frame,53,55+index,colors.ice);
   break;
  case 'sleet':
   umbrella(frame,19-step,6,skin,index%2===0);
   cross(frame,54-index,50+index,colors.snow,2);
   cross(frame,12,58-index,colors.ice);
   break;
  case 'storm':
   umbrella(frame,15+step,7,skin,index===2);
   if(index===1||index===2)bolt(frame,49,16);
   else cross(frame,55,20+index,colors.gold);
   break;
  case 'hail':
   umbrella(frame,17+step,6,skin,true);
   if(index%2)bolt(frame,5,13);
   for(let k=0;k<3;k++){
    box(frame,5+index+k*4,60-k%2,2,2,colors.snow);
    box(frame,49+index+k*4,60+k%2,2,2,colors.ice);
   }
   break;
  case 'wind':
   scarf(frame,x-5,neck,skin,5+step);
   box(frame,2+step,35,10+step,1,colors.mint);
   box(frame,45-step,51,13,1,colors.mint);
   break;
 }
 return frame;
}
async function stripe(frames){
 const width=4*edge,raw=Buffer.alloc(width*edge*4);
 for(let x=0;x<4;x++){
  for(let y=0;y<edge;y++)frames[x].copy(raw,(y*width+x*edge)*4,y*edge*4,(y+1)*edge*4);
 }
 return sharp(raw,{raw:{width,height:edge,channels:4}}).resize(512,128,{kernel:'nearest'}).png().toBuffer();
}

await fs.mkdir(publicWeather,{recursive:true});
const baseRows=new Map([['sun',0],['cloud',1],['rain',2],['snow',3]]);
for(const skin of [
 {name:'同频笑脸',smile:true,weather:'public/companion-weather.png',umbrella:['#305b53','#5db98e','#a5e9b3'],scarf:['#5379a7','#9bc7e4']},
 {name:'梨诺',smile:false,weather:'public/companion-weather-rino.png',umbrella:['#382a63','#9377d0','#e4c7f6'],scarf:['#664280','#b983be']},
]){
 const folder=path.join(library,skin.name),file=path.join(folder,'sprite.png');
 const poses=await Promise.all([0,1,2,3].map(row=>
  Promise.all([0,1,2,3].map(frame=>pose(file,row,frame,skin.smile?46:47)))));
 const manifest=JSON.stringify({format:companionSkinFormat,name:skin.name},null,2)+'\n';
 const zip={};
 const prefix='同频桌宠-'+skin.name+'/';
 for(const kind of weatherAnimationKinds){
  const row=baseRows.get(kind);
  const png=row===undefined?await stripe([0,1,2,3].map(index=>weatherFrame(kind,skin,poses,index))):
   await sharp(skin.weather).extract({left:0,top:row*128,width:512,height:128}).png().toBuffer();
  const name=weatherAnimationFile(kind);
  zip[prefix+name]=png;
  await fs.writeFile(path.join(folder,name),png);
  if(skin.smile)await fs.writeFile(path.join(publicWeather,name),png);
 }
 for(const name of ['sprite.png','idle-extra.png'])zip[prefix+name]=await fs.readFile(path.join(folder,name));
 zip[prefix+'skin.json']=strToU8(manifest);
 await fs.writeFile(path.join(folder,'skin.json'),manifest);
 await fs.writeFile(path.join(library,'同频桌宠-'+skin.name+'.zip'),zipSync(zip,{level:0}));
}
