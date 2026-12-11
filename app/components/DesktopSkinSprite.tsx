'use client';

import {useEffect,useState} from 'react';
import {weatherAnimationFile} from '../../lib/companion-weather.mjs';
import type {WeatherEffects,WeatherKind} from './DesktopWeather';

export type Skin={id:string,name:string,image:string,preview?:string,idleExtra?:string,weather?:string,weatherAnimations?:true};
type SkinRow='idle'|'hover'|'sleep'|'tap';
type IdleStage='standing'|'weather'|'doze'|'snore'|'drool'|'wake';
const weatherRows:Partial<Record<WeatherKind,number>>={sun:0,partly:1,'partly-night':1,cloud:1,
 drizzle:2,rain:2,'freezing-rain':2,sleet:2,storm:2,hail:2,snow:3};
const extraWeather=new Set<WeatherKind>(['partly-night','drizzle','freezing-rain','sleet','hail','rime']);
const idleRows={doze:0,snore:1,drool:2,wake:3};
const sleepCycle=[['doze',1200],['snore',5700],['drool',3400],['wake',1800]] as const;
export function skinWeatherImage(skin:Skin|null|undefined,kind:WeatherKind){
 if(!skin)return '/companion-weather/'+weatherAnimationFile(kind);
 return skin.weatherAnimations?`/desktop/companion-skins/${skin.id}-${weatherAnimationFile(kind)}`:undefined;
}

export function usePetIdle(enabled:boolean,weather?:WeatherKind,skinId?:string){
 const [stage,setStage]=useState<IdleStage>('standing');
 useEffect(()=>{
  if(!enabled)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer:ReturnType<typeof setTimeout>;
  const cycle:(readonly [IdleStage,number])[]=[['standing',10_500]];
  if(weather)cycle.push(['weather',3200]);
  cycle.push(...sleepCycle);
  function play(index:number){
   const [phase,delay]=cycle[index];
   setStage(phase);
   timer=setTimeout(()=>play((index+1)%cycle.length),delay);
  }
  function reset(){
   clearTimeout(timer);
   if(document.hidden||reduced.matches)setStage('standing');
   else play(0);
  }
  reset();
  document.addEventListener('visibilitychange',reset);
  reduced.addEventListener('change',reset);
  return()=>{
   clearTimeout(timer);
   document.removeEventListener('visibilitychange',reset);
   reduced.removeEventListener('change',reset);
  };
 },[enabled,weather,skinId]);
 return enabled?stage:'standing';
}

export function SkinSprite({skin,row='idle',weather,weatherEffects,idle='standing'}:{
 skin?:Skin|null,row?:SkinRow,weather?:WeatherKind,weatherEffects?:WeatherEffects,idle?:IdleStage,
}){
 const weatherAnimation=idle==='weather'&&weather?skinWeatherImage(skin,weather):undefined;
 const legacyWeatherRow=idle==='weather'&&!weatherAnimation&&weather&&skin?.weather?weatherRows[weather]:undefined;
 const sleepSheet=idle in idleRows&&(skin?skin.idleExtra:'/companion-idle.png');
 const spriteRow=legacyWeatherRow??(sleepSheet?idleRows[idle as keyof typeof idleRows]:undefined);
 const image=weatherAnimation||(legacyWeatherRow===undefined?sleepSheet:skin?.weather)||skin?.image||'/companion-smile.png';
 const fallbackWeather=idle==='weather'&&!weatherAnimation&&legacyWeatherRow===undefined?weather:undefined;
 const fallbackRow=fallbackWeather==='moon'?'sleep':fallbackWeather?'hover':idle in idleRows&&!sleepSheet?'sleep':row;
 const showLegacyEffects=idle==='weather'&&!weatherAnimation;
 const effect=showLegacyEffects&&weather&&(legacyWeatherRow===undefined||extraWeather.has(weather))?weather:undefined;
 const wind=showLegacyEffects&&(weather==='wind'||weatherEffects?.windy);
 const thunder=showLegacyEffects&&(weather==='storm'||weather==='hail'||weatherEffects?.thunder);
 return <span className="desktop-sprite" data-row={fallbackRow} data-idle-stage={idle} data-weather-effect={effect} data-weather-wind={wind||undefined}
  style={{backgroundImage:'url("'+image+'")',backgroundSize:weatherAnimation?'400% 100%':undefined,
   backgroundPositionY:spriteRow===undefined?undefined:(100*spriteRow/3)+'%'}}>
  {thunder&&<i className="desktop-sprite-thunder" aria-hidden="true"/>}
 </span>;
}
