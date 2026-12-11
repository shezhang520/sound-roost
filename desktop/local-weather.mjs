import {readFile, writeFile, rename} from 'node:fs/promises';
import path from 'node:path';

const minutes=60_000;
const weatherLifetime=15*minutes,locationLifetime=45*minutes,retryDelay=5*minutes,maximumAge=75*minutes;
const preferences=new Set(['auto','city','off']);
const forecastURL='https://api.open-meteo.com/v1/forecast';
const backupURL='https://api.met.no/weatherapi/locationforecast/2.0/compact';
const locationURL='https://ipwho.is/?fields=success,city,region,country_code,latitude,longitude,timezone.id';
const weatherProviders=new Set(['open-meteo','met-no']);
const locationSources=new Set(['windows','network','timezone']);
const normalizedZone=(zone)=>{
 if(typeof zone!=='string'||!zone)return '';
 try{return new Intl.DateTimeFormat('en',{timeZone:zone}).resolvedOptions().timeZone}catch{return ''}
};
const label=(value)=>typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,75):'';
const validCoordinates=({latitude,longitude})=>Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180;
const wmoKind=(code,day)=>{
 if(code===0)return day?'sun':'moon';
 if(code===1||code===2)return day?'partly':'partly-night';
 if(code===3)return 'cloud';
 if(code===45)return 'fog';
 if(code===48)return 'rime';
 if([51,53,55].includes(code))return 'drizzle';
 if([56,57,66,67].includes(code))return 'freezing-rain';
 if([61,63,65,80,81,82].includes(code))return 'rain';
 if([71,73,75,77,85,86].includes(code))return 'snow';
 if(code===95||code===97)return 'storm';
 if(code===96||code===99)return 'hail';
 return '';
};
const drySky=new Set(['sun','moon','partly','partly-night','cloud']);
const weatherKinds=new Set([...drySky,'fog','rime','drizzle','rain','freezing-rain','sleet','snow','storm','hail','wind']);
const isWindy=({wind,gust})=>wind>=40||gust>=55; // km/h at 10 m
function readingKind(reading){
 // Old cached forecasts contain the original numeric code.
 const kind=weatherKinds.has(reading.kind)?reading.kind:wmoKind(reading.code,reading.day);
 return drySky.has(kind)&&isWindy(reading)?'wind':kind;
}

function place(value){
 if(!value||!validCoordinates(value)||!label(value.name))return null;
 return {
   name:label(value.name),region:label(value.region),country:label(value.country),countryCode:label(value.countryCode).slice(0,2),
  latitude:Math.round(value.latitude*100)/100,longitude:Math.round(value.longitude*100)/100,
   zone:label(value.zone),source:locationSources.has(value.source)?value.source:'network',
 };
}

export function referenceCity(raw,zone){
 const canonical=normalizedZone(zone);
 if(!canonical||canonical==='UTC')return null;
 const cityName=canonical.split('/').at(-1).replaceAll('_',' ');
 const nameKey=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const cityNameKey=nameKey(cityName),aliases=new Map();
 let best=null,bestScore=-1;
 for(const line of raw.split('\n')){
  const [name,lat,lon,countryCode,cityZone,population,capital]=line.split('\t');
  if(!cityZone||!countryCode)continue;
  if(!aliases.has(cityZone))aliases.set(cityZone,normalizedZone(cityZone));
  if(aliases.get(cityZone)!==canonical)continue;
  const score=(nameKey(name)===cityNameKey?1e8:0)+(capital==='1'?1e7:0)+Number(population);
  if(score<=bestScore)continue;
  bestScore=score;
  best={name,latitude:Number(lat),longitude:Number(lon),countryCode,zone:cityZone,source:'timezone'};
 }
 return place(best);
}

function localityKey(location){return location?[location.latitude,location.longitude,location.zone].join('|'):''}

export function nearestCity(raw,{latitude,longitude}){
 if(!validCoordinates({latitude,longitude}))return null;
 const cosine=Math.cos(latitude*Math.PI/180);
 let best=null,bestScore=Infinity;
 for(const line of raw.split('\n')){
  const [name,lat,lon,countryCode,zone,population]=line.split('\t');
  const dy=Number(lat)-latitude;
  if(Math.abs(dy)>.72||!countryCode)continue;
  const dx=Math.abs(Number(lon)-longitude);
  const distance=Math.hypot(dy,Math.min(dx,360-dx)*cosine)*111.2;
  if(distance>80)continue;
  const metro=Math.min(8,Math.max(0,4*Math.log10(Number(population)/100)));
  const score=distance-metro;
  if(score>=bestScore)continue;
  bestScore=score;
  best={name,latitude:Number(lat),longitude:Number(lon),countryCode,zone,source:'windows'};
 }
 return place(best);
}

function number(value,min,max){
 return Number.isFinite(value)&&value>=min&&value<=max?Math.round(value):null;
}
function forecastDays(data){
 const dates=data?.time;
 return Array.isArray(dates)?dates.slice(0,3).flatMap((date,index)=>{
  const kind=readingKind({code:data.weather_code?.[index],day:true,wind:data.wind_speed_10m_max?.[index],gust:data.wind_gusts_10m_max?.[index]});
  const high=number(data.temperature_2m_max?.[index],-100,80),low=number(data.temperature_2m_min?.[index],-100,80);
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||!kind||high===null||low===null)return [];
  return [{date,kind,high,low,rain:number(data.precipitation_probability_max?.[index],0,100)}];
 }):[];
}

function openMeteoReading(value){
 const {current,daily}=value||{},code=current?.weather_code,day=current?.is_day===1;
 const temperature=number(current?.temperature_2m,-100,80);
 let kind=wmoKind(code,day);
 if(!kind||temperature===null)return null;
 // The rain and snow fields refer to the same current interval.
 if((kind==='rain'||kind==='drizzle'||kind==='snow')&&current.snowfall>0&&(current.rain>0||current.showers>0))kind='sleet';
 return {provider:'open-meteo',kind,temperature,feels:number(current.apparent_temperature,-120,100),
  wind:number(current.wind_speed_10m,0,400),humidity:number(current.relative_humidity_2m,0,100),
  gust:number(current.wind_gusts_10m,0,400),
  pressure:number(current.surface_pressure,250,1200),days:forecastDays(daily),updated:Date.now()};
}

function metKind(symbol){
 if(symbol.includes('sleet'))return 'sleet';
 if(symbol.includes('snow'))return 'snow';
 if(symbol.includes('thunder'))return 'storm';
 if(symbol.includes('rain'))return 'rain';
 if(symbol==='fog')return 'fog';
 if(symbol==='cloudy')return 'cloud';
 const night=symbol.endsWith('_night')||symbol.endsWith('_polartwilight');
 if(symbol.startsWith('partlycloudy')||symbol.startsWith('fair'))return night?'partly-night':'partly';
 return symbol.startsWith('clearsky')?(night?'moon':'sun'):'';
}
function metSeries(value){
 const series=value?.properties?.timeseries;
 if(!Array.isArray(series))return [];
 return series.slice(0,96).flatMap(step=>{
  const data=step?.data,details=data?.instant?.details;
  const symbol=(data?.next_1_hours||data?.next_6_hours||data?.next_12_hours)?.summary?.symbol_code;
  const time=Date.parse(step?.time),temperature=number(details?.air_temperature,-100,80);
  if(!Number.isFinite(time)||temperature===null||typeof symbol!=='string')return [];
  const kind=metKind(symbol);
  if(!kind)return [];
  return [{time,temperature,kind,thunder:symbol.includes('thunder'),wind:number(details.wind_speed*3.6,0,400),
   gust:number(details.wind_speed_of_gust*3.6,0,400),humidity:number(details.relative_humidity,0,100)}];
 });
}
function metReading(series,location){
 if(!Array.isArray(series)||!series.length)return null;
 const now=Date.now();
 const current=series.find(step=>step.time>=now-60*minutes);
 if(!current||current.time>now+2*60*minutes||!readingKind(current))return null;
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:normalizedZone(location.zone)||'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
 const today=date.format(now).slice(0,10);
 const days=new Map();
 for(const step of series){
  const {time,temperature}=step;
  const [dayKey,hour]=date.format(time).split(' ');
  if(dayKey<today)continue;
  const kind=readingKind({...step,day:true}),distanceFromNoon=Math.abs(Number(hour)-12);
  let forecast=days.get(dayKey);
  if(!forecast){
   if(days.size===3)break;
   forecast={date:dayKey,kind,low:temperature,high:temperature,rain:null,distanceFromNoon};days.set(dayKey,forecast);
  }
  forecast.low=Math.min(forecast.low,temperature);forecast.high=Math.max(forecast.high,temperature);
  if(distanceFromNoon<forecast.distanceFromNoon){
   forecast.kind=kind;
   forecast.distanceFromNoon=distanceFromNoon;
  }
 }
 return {provider:'met-no',kind:readingKind(current),thunder:current.thunder===true,temperature:current.temperature,feels:null,
  wind:current.wind,gust:current.gust,humidity:current.humidity,pressure:null,updated:Math.min(now,current.time),
  days:[...days.values()].map(({date,kind,high,low,rain})=>({date,kind,high,low,rain}))};
}

export class LocalWeather {
 constructor(folder,{fetchJSON,systemLocation,cities,systemZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone,version='1'}={}){
  this.file=path.join(folder,'local-weather.json');
  this.fetchJSON=fetchJSON||this.requestJSON;
  this.systemLocation=systemLocation;
  this.systemZone=systemZone;
  this.cities=cities;
  this.weatherAgent=`GardenerSoundRoost/${/^\d+(?:\.\d+)*$/.test(version)?version:'1'} (+https://github.com/shezhang520)`;
  this.nextLocate=0;
  this.nextRefresh=0;
  this.queue=Promise.resolve();
  this.ready=this.load();
 }
 async load(){
  this.settings={mode:'off',networkFallback:false,location:null,locationAt:0,current:null,backup:null};
  try{
   const value=JSON.parse(await readFile(this.file,'utf8'));
   if(!preferences.has(value.mode))return;
   const networkFallback=value.networkFallback===true;
   const cachedLocation=place(value.location),location=cachedLocation?.source==='network'&&!networkFallback?null:cachedLocation;
   const weather=value.current;
   const current=location&&weather&&Number.isFinite(weather.temperature)&&Number.isFinite(weather.updated)
    &&weather.updated<=Date.now()&&readingKind(weather)?weather:null;
   const backup=value.backup?.key===localityKey(location)&&Number.isFinite(value.backup.retryAt)?value.backup:null;
   this.settings={mode:value.mode==='city'?'auto':value.mode,networkFallback,location,locationAt:location?Number(value.locationAt)||0:0,current,backup};
  }catch{}
 }
 save(){
  const snapshot=JSON.stringify(this.settings);
  this.queue=this.queue.catch(()=>{}).then(async()=>{
   await writeFile(this.file+'.tmp',snapshot,{mode:0o600});
   await rename(this.file+'.tmp',this.file);
  });
  return this.queue;
 }
 async requestJSON(url,{headers,withResponse=false,limit=131072}={}){
  const response=await fetch(url,{redirect:'error',headers,signal:AbortSignal.timeout(5500)});
  if(withResponse&&response.status===304)return {status:304,headers:response.headers,value:null};
  if(!response.ok)throw Error('天气服务暂时不可用');
  const reader=response.body.getReader();
  const chunks=[];let bytes=0;
  try{
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    bytes+=value.length;
    if(bytes>limit)throw Error('天气服务暂时不可用');
    chunks.push(value);
   }
  }finally{await reader.cancel().catch(()=>{})}
  const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return withResponse?{status:response.status,headers:response.headers,value}:value;
 }
 cityData(){
  return this.cities?(this.cityList??=readFile(this.cities,'utf8').catch(()=>'')):Promise.resolve('');
 }
 async reference(){
  const zone=this.systemZone();
  if(this.referenceZone!==zone){
   const reference=referenceCity(await this.cityData(),zone);
   if(this.systemZone()!==zone)return reference;
   this.referenceZone=zone;
   this.referenceLocation=reference;
  }
  return this.referenceLocation;
 }
 async calendarLocation(){
  await this.ready;
  const location=this.settings.location;
  return location&&location.source!=='timezone'?location:this.reference();
 }
 async locate(networkFallback){
  try{
   const coordinates=await this.systemLocation?.();
   if(coordinates&&validCoordinates(coordinates)){
    const city=nearestCity(await this.cityData(),coordinates);
    if(city)return city;
   }
  }catch{}
  if(networkFallback){
   try{
    const data=await this.fetchJSON(locationURL);
    const city=data.success===true?place({...data,name:label(data.city)||data.region,countryCode:data.country_code,zone:data.timezone?.id}):null;
    if(city)return city;
   }catch{}
  }
  return this.reference();
 }
 async backupForecast(settings,location){
  const key=localityKey(location),previous=settings.backup?.key===key?settings.backup:null,now=Date.now();
  if(previous?.retryAt>now)return metReading(previous.series,location);
  const url=new URL(backupURL);
  url.search=new URLSearchParams({lat:String(location.latitude),lon:String(location.longitude)});
  const headers={'User-Agent':this.weatherAgent};
  if(previous?.modified)headers['If-Modified-Since']=previous.modified;
  try{
   const result=await this.fetchJSON(url,{headers,withResponse:true,limit:512*1024});
   const series=result.status===304?previous?.series:metSeries(result.value);
   const modified=label(result.headers?.get('last-modified'))||previous?.modified||'';
   const expire=Date.parse(result.headers?.get('expires'))||0;
   settings.backup={key,retryAt:Math.max(expire,now+180*minutes),modified,series};
   return metReading(series,location);
  }catch{
   settings.backup={...previous,key,retryAt:now+30*minutes};
   return metReading(previous?.series,location);
  }
 }
 async refresh(settings,force=false){
  const now=Date.now();
  const beforeAt=settings.locationAt;
  let location=settings.location,locatedAt=beforeAt;
  if(!location||now-locatedAt>locationLifetime){
   try{
    const estimated=await this.locate(settings.networkFallback);
    if(estimated&&(estimated.source!=='timezone'||!location||location.source==='timezone')){location=estimated;locatedAt=now;}
   }catch{}
  }
  if(this.settings!==settings)return;
  if(!location){this.nextRefresh=now+retryDelay;return;}
  const moved=localityKey(location)!==localityKey(settings.location);
  settings.location=location;settings.locationAt=locatedAt;
  if(moved){settings.current=null;settings.backup=null;}
  if(moved||locatedAt!==beforeAt)await this.save().catch(()=>{});
  if(settings.mode==='off'||this.settings!==settings)return;
  if(!force&&settings.current&&now-settings.current.updated<weatherLifetime)return;
  const url=new URL(forecastURL);
  url.search=new URLSearchParams({latitude:String(location.latitude),longitude:String(location.longitude),
   current:'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_gusts_10m,rain,showers,snowfall,relative_humidity_2m,surface_pressure',
   daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max',timezone:'auto',forecast_days:'3'});
  let reading;
  try{reading=openMeteoReading(await this.fetchJSON(url))}catch{}
  if(this.settings!==settings)return;
  reading??=await this.backupForecast(settings,location);
  if(this.settings!==settings)return;
  if(reading&&(reading.provider==='open-meteo'||!settings.current||settings.current.provider==='met-no'||
    Date.now()-settings.current.updated>=weatherLifetime))settings.current=reading;
  await this.save().catch(()=>{});
 }
 snapshot(reference=null){
  const {mode,networkFallback,current}=this.settings;
  const location=this.settings.location||reference;
  const age=Date.now()-(current?.updated||0),fresh=mode!=='off'&&!!current&&age<=maximumAge;
  return {mode,networkFallback,city:location?.name||'',region:location?.region||'',zone:location?.zone||'',
   country:location?.country||'',countryCode:location?.countryCode||'',source:location?.source||'',
   current:fresh?{kind:readingKind(current),windy:isWindy(current),thunder:current.thunder===true,temperature:current.temperature,feels:current.feels??null,
    wind:current.wind??null,gust:current.gust??null,humidity:current.humidity??null,pressure:current.pressure??null,
    days:Array.isArray(current.days)?current.days:[],updated:current.updated,stale:age>30*minutes,
    provider:weatherProviders.has(current.provider)?current.provider:'open-meteo'}:null};
 }
 async action({action='status',mode,enabled}={}){
  await this.ready;
  if(action==='locate'||action==='refresh'){
   const now=Date.now();
   if(now>=this.nextLocate&&!this.pending){
    this.nextLocate=now+15_000;
    if(action==='locate')this.settings={...this.settings,locationAt:0};
    this.nextRefresh=0;
   }
  }
  if(action==='configure'){
   if(mode!=='auto'&&mode!=='off')throw Error('天气设置无效');
   this.settings={...this.settings,mode,current:null};
   this.nextRefresh=0;
   await this.save();
  }else if(action==='network'){
   if(typeof enabled!=='boolean')throw Error('天气设置无效');
   const retainLocation=this.settings.location?.source==='windows'||!enabled&&this.settings.location?.source==='timezone';
   this.settings={...this.settings,networkFallback:enabled,
    ...(retainLocation?{}:{location:null,locationAt:0,current:null,backup:null})};
   this.nextRefresh=0;
   await this.save();
  }else if(action!=='status'&&action!=='locate'&&action!=='refresh')throw Error('天气设置无效');
  const settings=this.settings,now=Date.now();
  const outdatedZone=settings.location?.source==='timezone'&&normalizedZone(this.systemZone())!==normalizedZone(settings.location.zone);
  if(outdatedZone&&!this.pending){settings.location=null;settings.locationAt=0;settings.current=null;settings.backup=null;this.nextRefresh=0;}
  if(this.pending?.settings===settings)await this.pending.job;
  else if(now>=this.nextRefresh&&(action==='locate'||!settings.location||now-settings.locationAt>=locationLifetime||settings.mode!=='off'&&(action==='refresh'||!settings.current||now-settings.current.updated>=weatherLifetime||now-settings.locationAt>=locationLifetime))){
   this.nextRefresh=now+retryDelay;
   const job=this.refresh(settings,action==='refresh');
   this.pending={settings,job};
   try{await job}finally{if(this.pending?.job===job)this.pending=null;}
  }
  const reference=settings.mode==='off'&&!settings.location?await this.reference():null;
  return this.snapshot(reference);
 }
}
