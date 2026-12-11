'use client';

import {useEffect,useRef,useState,type ReactNode} from 'react';
import {CalendarDays,ChevronDown,ChevronUp,Clock3,Cloud,CloudDrizzle,CloudFog,CloudHail,CloudLightning,CloudMoon,CloudRain,CloudSnow,CloudSun,Droplet,Gauge,LocateFixed,MapPin,Moon,RefreshCw,Sun,Wind,X} from 'lucide-react';
import {getLanguage,tr as t} from '../../lib/language.mjs';
import {isWeatherItem,type Shortcut} from './DesktopShortcuts';

const labels={sun:'晴',moon:'晴夜',partly:'晴间多云','partly-night':'夜间晴间多云',cloud:'多云',fog:'雾',rime:'结霜雾',
 drizzle:'毛毛雨',rain:'雨','freezing-rain':'冻雨',sleet:'雨夹雪',snow:'雪',storm:'雷雨',hail:'雷雨伴冰雹',wind:'大风'};
export type WeatherKind=keyof typeof labels;
export type WeatherEffects={windy?:boolean,thunder?:boolean};
type Mode='auto'|'off';
type Forecast={date:string,kind:WeatherKind,high:number,low:number,rain:number|null};
type Weather={mode:Mode,networkFallback?:boolean,city:string,region:string,zone:string,country:string,countryCode:string,source:''|'windows'|'network'|'timezone',
 current:(WeatherEffects&{kind:WeatherKind,temperature:number,feels:number|null,wind:number|null,gust?:number|null,humidity:number|null,pressure:number|null,
  days:Forecast[],updated:number,stale:boolean,provider?:'open-meteo'|'met-no'})|null};
type Panel='date'|'time'|'city'|'weather';
type WeatherBridge=(input:{action:'status'|'configure'|'locate'|'network'|'refresh',mode?:Mode,enabled?:boolean})=>Promise<Weather>;
type Holidays={country:string,available:boolean,days:Record<string,string[]>};
type WeatherAPI={localWeather?:WeatherBridge,localHolidays?:(input:{year:number,language:string})=>Promise<Holidays>};
const bridge=()=>window.tongpin as unknown as WeatherAPI|undefined;
const icons={sun:Sun,moon:Moon,partly:CloudSun,'partly-night':CloudMoon,cloud:Cloud,fog:CloudFog,rime:CloudFog,
 drizzle:CloudDrizzle,rain:CloudRain,'freezing-rain':CloudHail,sleet:CloudHail,snow:CloudSnow,storm:CloudLightning,hail:CloudHail,wind:Wind};
const locationLabels={windows:'Windows 定位',network:'网络估算',timezone:'系统时区估算','':'暂未定位'};
const weatherInterval=300_000;
const browserZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
const panels={date:'日期',time:'当地时间',city:'国家与城市',weather:'当地天气'};

export function useDesktopWeather(enabled:boolean,petVisible:boolean){
 const [state,setState]=useState<Weather|null>(null);
 const active=useRef(false),pending=useRef(false),revision=useRef(0),petShown=useRef(petVisible);
 petShown.current=petVisible;
 async function refresh(){
  const client=bridge()?.localWeather;
  if(pending.current||!active.current||!client)return;
  const started=revision.current;
  pending.current=true;
  try{const next=await client({action:'status'});if(active.current&&revision.current===started)setState(next)}
  catch{}
  finally{pending.current=false;}
 }
 useEffect(()=>{
  active.current=enabled;
  if(!enabled)return;
  const poll=()=>{if(!document.hidden||petShown.current)void refresh()};
  const initial=setTimeout(poll,500);
  const timer=setInterval(poll,weatherInterval);
  document.addEventListener('visibilitychange',poll);
  window.addEventListener('tongpin-desktop-bridge-ready',poll);
  return()=>{
   active.current=false;revision.current++;
   clearTimeout(initial);clearInterval(timer);
   document.removeEventListener('visibilitychange',poll);
   window.removeEventListener('tongpin-desktop-bridge-ready',poll);
  };
 },[enabled]);
 useEffect(()=>{if(enabled&&petVisible)void refresh()},[enabled,petVisible]);
 async function change(input:Parameters<WeatherBridge>[0]){
  const client=bridge()?.localWeather;
  if(!client)return;
  const started=++revision.current;
  const next=await client(input);
  if(active.current&&revision.current===started)setState(next);
  return next;
 }
 return {state,configure:(mode:Mode)=>change({action:'configure',mode}),locate:()=>change({action:'locate'}),refresh:()=>change({action:'refresh'}),
  setNetworkFallback:(enabled:boolean)=>change({action:'network',enabled})};
}

function displayCountry(code:string,fallback:string,locale:string){
 if(!/^[A-Z]{2}$/.test(code))return fallback;
 try{return new Intl.DisplayNames(locale,{type:'region',fallback:'none'}).of(code)||fallback}catch{return fallback}
}
function CountryFlag({code}:{code:string}){
 if(!/^[A-Z]{2}$/.test(code))return <MapPin size={28} aria-hidden="true"/>;
 const flag=String.fromCodePoint(...Array.from(code,letter=>0x1f1e6+letter.charCodeAt(0)-65));
 return <span className="desktop-country-flag" aria-hidden="true">{flag}</span>;
}
function inZone(zone:string){
 try{new Intl.DateTimeFormat('en',{timeZone:zone});return zone}catch{return browserZone()}
}
function zonedNumbers(now:Date,zone:string){
 const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric',
  hour:'numeric',minute:'numeric',second:'numeric',hourCycle:'h23'});
 return Object.fromEntries(formatter.formatToParts(now).map(({type,value})=>[type,Number(value)]));
}
const shortTime=(now:Date,zone:string,locale:string,seconds=false)=>new Intl.DateTimeFormat(locale,{
 timeZone:zone,hour:'2-digit',minute:'2-digit',second:seconds?'2-digit':undefined,hourCycle:'h23'
}).format(now);
const isoDay=(date:Date)=>date.toISOString().slice(0,10);

function WeatherIcon({kind,size=17}:{kind?:WeatherKind,size?:number}){
 const Icon=kind?icons[kind]:CloudDrizzle;
 return <span className="desktop-weather-icon" data-weather={kind||undefined} aria-hidden="true"><Icon size={size}/></span>;
}

export function useClock(seconds:boolean){
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const period=seconds?1000:60_000;
  const tick=()=>{setNow(new Date());timer=setTimeout(tick,period+25-Date.now()%period)};
  const wake=()=>{clearTimeout(timer);tick()};
  tick();
  document.addEventListener('visibilitychange',wake);
  return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',wake)};
 },[seconds]);
 return now;
}

function DesktopCalendar({now,zone,locale,state}:{now:Date,zone:string,locale:string,state:Weather|null}){
 const [offset,setOffset]=useState(0);
 const [data,setData]=useState<{key:string,holidays:Holidays|null}>();
 const today=zonedNumbers(now,zone),actual=new Date(Date.UTC(today.year,today.month-1,today.day));
 const month=new Date(Date.UTC(today.year,today.month-1+offset,1));
 const year=month.getUTCFullYear(),monthNumber=month.getUTCMonth();
 const firstDay=(month.getUTCDay()+6)%7;
 const dates=Array.from({length:42},(_,i)=>new Date(Date.UTC(year,monthNumber,1-firstDay+i)));
 const startYear=dates[0].getUTCFullYear(),endYear=dates[41].getUTCFullYear();
 const scope=[startYear,endYear,year,state?.countryCode,state?.region,zone,locale].join('|');
 useEffect(()=>{
  let cancelled=false;
  const query=bridge()?.localHolidays;
  if(!query)return;
  const years=[...new Set([year,startYear,endYear])];
  Promise.all(years.map(year=>query({year,language:locale}))).then(([current,...others])=>{
   if(cancelled)return;
   const days=Object.assign({},current.days,...others.filter(item=>item.country===current.country).map(item=>item.days));
   setData({key:scope,holidays:{...current,days}});
  }).catch(()=>{if(!cancelled)setData({key:scope,holidays:null})});
  return()=>{cancelled=true};
 },[scope,year,startYear,endYear,locale]);
 const holidays=data?.key===scope?data.holidays:null;
 const country=displayCountry(holidays?.country||state?.countryCode||'',state?.country||'',locale);
 const headings=new Intl.DateTimeFormat(locale,{timeZone:'UTC',weekday:locale==='en'?'short':'narrow'});
 const monthTitle=new Intl.DateTimeFormat(locale,{timeZone:'UTC',year:'numeric',month:'long'}).format(month);
 const full=new Intl.DateTimeFormat(locale,{timeZone:'UTC',dateStyle:'full'});
 const day=new Intl.NumberFormat(locale,{useGrouping:false});
 const shortDate=new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'short',day:'numeric'});
 const monthHolidays=new Map<string,{first:Date,last:Date}[]>();
 for(const date of dates){
  if(date.getUTCMonth()!==monthNumber)continue;
  for(const name of holidays?.days[isoDay(date)]||[]){
   const ranges=monthHolidays.get(name)||[];
   const previous=ranges.at(-1);
   if(previous&&date.getUTCDate()===previous.last.getUTCDate()+1)previous.last=date;
   else ranges.push({first:date,last:date});
   monthHolidays.set(name,ranges);
  }
 }
 return <>
  <div className="desktop-calendar-navigation">
   <strong aria-live="polite">{monthTitle}</strong><span>
    <button type="button" className="desktop-cap-button" aria-label={t('上个月')} disabled={year===1900&&monthNumber===0}
     onClick={()=>setOffset(value=>value-1)}><ChevronUp size={16}/></button>
    <button type="button" className="desktop-cap-button" aria-label={t('下个月')} disabled={year===2100&&monthNumber===11}
     onClick={()=>setOffset(value=>value+1)}><ChevronDown size={16}/></button>
   </span>
  </div>
  <table className="desktop-calendar" aria-label={monthTitle}>
   <thead><tr>{Array.from({length:7},(_,i)=><th key={i} scope="col">{headings.format(new Date(Date.UTC(2024,0,1+i)))}</th>)}</tr></thead>
   <tbody>{Array.from({length:6},(_,week)=><tr key={week}>{dates.slice(week*7,week*7+7).map(date=>{
    const iso=isoDay(date),names=holidays?.days[iso]||[],name=names.join(' · ');
    return <td key={iso} data-outside={date.getUTCMonth()!==monthNumber||undefined} data-holiday={!!names.length||undefined}>
     <time aria-current={date.getUTCMonth()===monthNumber&&+date===+actual?'date':undefined} dateTime={iso} title={[full.format(date),name].filter(Boolean).join(' · ')}>
      <span>{day.format(date.getUTCDate())}</span>{name&&<small>{name}</small>}
     </time>
    </td>;
   })}</tr>)}</tbody>
  </table>
  <div className="desktop-calendar-footer">
   <div><CalendarDays size={14}/><strong>{country?t('{0} · 公共节日',country):t('公共节日')}</strong></div>
   <button type="button" onClick={()=>setOffset(0)} disabled={!offset}>{t('回到今天')}</button>
  </div>
  {monthHolidays.size>0?<ul className="desktop-calendar-holidays">{Array.from(monthHolidays,([name,ranges])=>
   <li key={name}><span>{name}</span><small>{ranges.map(({first,last})=>
    +first===+last?shortDate.format(first):shortDate.formatRange(first,last)).join(' · ')}</small></li>
  )}</ul>:<p className="desktop-calendar-summary">{t(holidays?.available?'本月无公共节日':data?.key===scope?'暂无该地区的节日资料':'正在加载节日…')}</p>}
 </>;
}

function ClockTiles({value}:{value:string}){
 return <span className="desktop-clock-tiles" aria-hidden="true">{[...value].map((digit,index)=>
  <span key={index} className="desktop-clock-tile"><span key={digit}>{digit}</span></span>)}</span>;
}
function DesktopClock({now,zone,locale,location}:{now:Date,zone:string,locale:string,location:string}){
 const {hour,minute,second}=zonedNumbers(now,zone),clock=new Intl.NumberFormat(locale,{minimumIntegerDigits:2,useGrouping:false});
 const full=new Intl.DateTimeFormat(locale,{timeZone:zone,weekday:'long',month:'long',day:'numeric'}).format(now);
 const zoneLabel=new Intl.DateTimeFormat(locale,{timeZone:zone,timeZoneName:'long'}).formatToParts(now).find(part=>part.type==='timeZoneName')?.value||zone;
 const offset=new Intl.DateTimeFormat(locale,{timeZone:zone,timeZoneName:'shortOffset'}).formatToParts(now).find(part=>part.type==='timeZoneName')?.value;
 const local=browserZone();
 return <div className="desktop-clock">
  <div className="desktop-clock-face">
   <time aria-label={shortTime(now,zone,locale,true)} dateTime={now.toISOString()}>
    <ClockTiles value={clock.format(hour)}/><span className="desktop-clock-colon" aria-hidden="true"/><ClockTiles value={clock.format(minute)}/>
    <span className="desktop-clock-seconds" aria-hidden="true">{clock.format(second)}</span>
   </time>
   <span>{full}</span>
  </div>
  <div className="desktop-clock-reading"><strong>{location||t('系统时区')}</strong><small>{zoneLabel} · {offset}</small></div>
  {local!==zone&&<div className="desktop-clock-local"><span>{t('本机时间')}</span><time>{shortTime(now,local,locale)}</time></div>}
 </div>;
}

export function DesktopWeather({model,blocked,onOpen,items,renderShortcut}:{model:ReturnType<typeof useDesktopWeather>,blocked:boolean,
 onOpen:()=>void,items:Shortcut[],renderShortcut:(item:Shortcut)=>ReactNode}){
 const [panel,setPanel]=useState<Panel|null>(null),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const anchor=useRef<HTMLDivElement>(null);
 const {state}=model,now=useClock(panel==='time'),locale=getLanguage(),current=state?.current;
 const zone=inZone(state?.zone||browserZone());
 const rawCity=state?.city||'';
 const cityName=/^(tokyo|東京|东京)$/i.test(rawCity)?locale==='zh-CN'?'东京':locale==='ja'?'東京':'Tokyo':rawCity;
 const country=displayCountry(state?.countryCode||'',state?.country||'',locale);
 const location=[country,cityName].filter(Boolean).join(' · ');
 const date=new Intl.DateTimeFormat(locale,{timeZone:zone,year:'numeric',month:'short',day:'numeric',weekday:'short'}).format(now);
 const time=shortTime(now,zone,locale);
 useEffect(()=>{
  if(!panel)return;
  const outside=(event:PointerEvent)=>{if(!anchor.current?.contains(event.target as Node)||(event.target as Element)?.closest?.('[data-caption-shortcut]'))setPanel(null)};
  const escape=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();setPanel(null);anchor.current?.querySelector<HTMLButtonElement>(`[data-weather-trigger="${panel}"]`)?.focus()}
  };
  document.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape)};
 },[panel]);
 useEffect(()=>{if(blocked||panel&&!items.includes(panel))setPanel(null)},[blocked,items,panel]);
 function show(next:Panel|null){
  onOpen();setMessage('');setPanel(panel===next?null:next);
 }
 async function update(action:'weather'|'locate'|'network'|'refresh'){
  if(busy)return;
  setBusy(true);setMessage('');
  try{
   const next=action==='locate'?await model.locate():action==='refresh'?await model.refresh():
    action==='network'?await model.setNetworkFallback(!state?.networkFallback):await model.configure(state?.mode==='off'?'auto':'off');
   if(action==='locate'&&!next?.city)setMessage(t('暂时无法获取城市'));
  }
  catch(error){setMessage(t((error as Error).message))}
  finally{setBusy(false)}
 }
 const condition=current?t(labels[current.kind])+(current.windy&&current.kind!=='wind'?' · '+t('大风'):''):'';
 const status=current?condition+' '+current.temperature+'°C':t(state?.mode==='off'?'天气已关闭':state?'天气暂不可用':'正在获取天气');
 const trigger=(key:Panel,contents:ReactNode,hint:string)=><button key={key} type="button" data-weather-trigger={key}
  aria-expanded={panel===key} aria-haspopup="dialog" aria-label={t(panels[key])} title={hint} disabled={blocked}
  onClick={()=>show(key)}>{contents}</button>;
 return <div className="desktop-weather" ref={anchor}>
   <div className="desktop-weather-chips" role="group" aria-label={t('标题栏快捷项')}>
   {items.map(item=>{
    if(!isWeatherItem(item))return renderShortcut(item);
    if(item==='date')return trigger(item,<><CalendarDays size={14}/><span>{date}</span></>,date);
    if(item==='time')return trigger(item,<><Clock3 size={14}/><time>{time}</time></>,time+' · '+zone);
    if(item==='city')return trigger(item,<><MapPin size={14}/><span>{location||t('当地位置')}</span></>,location||t('当地位置'));
    return trigger(item,<><WeatherIcon kind={current?.kind}/>{current&&<>
     <span className="desktop-weather-condition">{t(labels[current.kind])}</span>
     <span className="desktop-weather-temperature">{current.temperature}°</span>
    </>}</>,status);
   })}
  </div>
  {panel&&<section key={panel} className="desktop-weather-panel" data-panel={panel} role="dialog" aria-label={t(panels[panel])}>
   <header className="desktop-weather-header">
    <h2>{t(panels[panel])}</h2>
    <button type="button" className="desktop-cap-button" aria-label={t('关闭')} onClick={()=>setPanel(null)}><X size={16}/></button>
   </header>
   {panel==='date'&&<DesktopCalendar now={now} zone={zone} locale={locale} state={state}/>}
   {panel==='time'&&<DesktopClock now={now} zone={zone} locale={locale} location={location}/>}
   {panel==='city'&&<>
    <div className="desktop-weather-place"><span><CountryFlag code={state?.countryCode||''}/></span>
     <div><small>{country}</small><strong>{cityName||t('当地位置')}</strong></div></div>
    <div className="desktop-location-detail"><span>{t('时区')}</span><strong>{zone}</strong></div>
    <div className="desktop-location-detail"><span>{t('位置来源')}</span><strong>{t(locationLabels[state?.source||''])}</strong></div>
    <div className="desktop-weather-options">
     <button type="button" disabled={busy} onClick={()=>void update('locate')}><LocateFixed size={14}/>{t('重新定位')}</button>
     {(state?.source!=='windows'||state.networkFallback)&&<button type="button" disabled={busy||!state}
      onClick={()=>void update('network')}>{t(state?.networkFallback?'关闭网络定位':'允许按网络估算城市')}</button>}
    </div>
    {state?.source==='timezone'&&<p className="desktop-weather-source">{t('天气使用当前时区的参考城市。Windows 定位成功后会自动更新。')}</p>}
    {state?.source!=='windows'&&!state?.networkFallback&&<p className="desktop-weather-source">{t('Windows 无法定位时，可允许按公网 IP 估算所在城市。')}</p>}
   </>}
   {panel==='weather'&&<>
    <div className="desktop-weather-current" data-condition={current?.kind}>
     <small><MapPin size={13}/>{location||t('当地天气')}{state?.source==='timezone'&&<span className="desktop-weather-estimate">{t('时区参考')}</span>}</small>
     <div className="desktop-weather-reading"><WeatherIcon kind={current?.kind} size={56}/>
      {current?<><strong>{current.temperature}<span>°C</span></strong><div><b>{condition}</b>
       {current.feels!==null&&<span>{t('体感 {0}°',current.feels)}</span>}</div></>:<p>{status}</p>}
     </div>
     {current?.days[0]&&<span className="desktop-weather-high-low">{t('最高 {0}° · 最低 {1}°',current.days[0].high,current.days[0].low)}</span>}
    </div>
    {current&&<>
     <div className="desktop-weather-metrics">
      {current.wind!==null&&<span><Wind size={13}/>{t('风速')}<strong>{current.wind} km/h</strong></span>}
      {current.gust!=null&&current.windy&&<span><Wind size={13}/>{t('阵风')}<strong>{current.gust} km/h</strong></span>}
      {current.humidity!==null&&<span><Droplet size={13}/>{t('湿度')}<strong>{current.humidity}%</strong></span>}
      {current.pressure!==null&&<span><Gauge size={13}/>{t('气压')}<strong>{current.pressure} hPa</strong></span>}
     </div>
     {current.days.length>0&&<div className="desktop-weather-forecast" aria-label={t('未来三天')}>{current.days.map((day,i)=>
      <div key={day.date}>
       <span>{i===0?t('今天'):new Intl.DateTimeFormat(locale,{timeZone:'UTC',weekday:'short'}).format(new Date(day.date+'T12:00:00Z'))}</span>
       <span title={t(labels[day.kind])}><WeatherIcon kind={day.kind}/></span>
       <span className="desktop-weather-rain">{day.rain!==null&&<><Droplet size={12}/>{day.rain}%</>}</span>
       <span>{day.low}° <strong>{day.high}°</strong></span>
      </div>)}</div>}
    </>}
    <div className="desktop-weather-options">
     {state?.mode!=='off'&&<button type="button" disabled={busy} onClick={()=>void update('refresh')}><RefreshCw size={13}/>{t('刷新天气')}</button>}
     {items.includes('city')&&!state?.city&&state?.mode!=='off'&&<button type="button" onClick={()=>show('city')}><MapPin size={13}/>{t('检查位置')}</button>}
     <button type="button" disabled={busy} onClick={()=>void update('weather')}>{t(state?.mode==='off'?'开启天气':'关闭天气')}</button>
    </div>
    {current&&<p className="desktop-weather-source">{t(current.provider==='met-no'?'预报时间 {0}':'更新于 {0}',shortTime(new Date(current.updated),zone,locale))}
     {current.stale?' · '+t('上次更新'):''}<span aria-hidden="true"> · </span>
     {current.provider==='met-no'?<a href="https://www.met.no/en" target="_blank" rel="noreferrer">MET Norway</a>:
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>}
     <span aria-hidden="true"> · </span><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>}
   </>}
   {(busy||message)&&<p className="desktop-weather-message" role="status">{busy?t('正在查询…'):message}</p>}
  </section>}
 </div>;
}
