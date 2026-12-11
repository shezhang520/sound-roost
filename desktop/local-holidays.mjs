import Holidays from 'date-holidays';

const calendarCache=new Map();
const languageCodes={'zh-CN':'zh',en:'en',ja:'jp'};
const dayMs=86_400_000;
const dateKey=time=>new Date(time).toISOString().slice(0,10);

const names={
 newYear:['元旦','New Year’s Day','元日'],
 spring:['春节','Spring Festival','春節'],
 qingming:['清明节','Qingming Festival','清明節'],
 labour:['劳动节','Labour Day','労働節'],
 dragonBoat:['端午节','Dragon Boat Festival','端午節'],
 midAutumn:['中秋节','Mid-Autumn Festival','中秋節'],
 national:['国庆节','National Day','国慶節'],
 goodFriday:['耶稣受难日','Good Friday','聖金曜日'],
 easterEve:['复活节前日','Holy Saturday','聖土曜日'],
 buddha:['佛诞节','Buddha’s Birthday','仏誕節'],
 midAutumnAfter:['中秋节翌日','Day after Mid-Autumn Festival','中秋節の翌日'],
 doubleNinth:['重阳节','Chong Yeung Festival','重陽節'],
 allSouls:['追思节','All Souls’ Day','死者の日'],
 immaculate:['圣母无原罪瞻礼','Immaculate Conception','無原罪の聖マリアの祭日'],
 macau:['澳门特区成立纪念日','Macao SAR Establishment Day','マカオ特別行政区成立記念日'],
 solstice:['冬至','Winter Solstice','冬至'],
 christmasEve:['平安夜','Christmas Eve','クリスマス・イブ'],
 christmas:['圣诞节','Christmas Day','クリスマス'],
};
// Annual public holiday schedules, excluding make-up workdays and civil-service-only leave.
// CN: https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm
//     https://www.gov.cn/zhengce/content/202611/content_7085101.htm
// MO: https://www.gov.mo/zh-hans/public-holidays/year-2026/
//     https://www.gov.mo/zh-hans/public-holidays/year-2027/
const schedules={
 CN:{
  2026:[['newYear','01-01','01-03'],['spring','02-15','02-23'],['qingming','04-04','04-06'],['labour','05-01','05-05'],
   ['dragonBoat','06-19','06-21'],['midAutumn','09-25','09-27'],['national','10-01','10-07']],
  2027:[['newYear','01-01','01-03'],['spring','02-05','02-13'],['qingming','04-03','04-05'],['labour','05-01','05-05'],
   ['dragonBoat','06-09'],['midAutumn','09-15'],['national','10-01','10-07']],
 },
 MO:{
  2026:[['newYear','01-01'],['spring','02-17','02-19'],['goodFriday','04-03'],['easterEve','04-04'],['qingming','04-05'],
   ['labour','05-01'],['buddha','05-24'],['dragonBoat','06-19'],['midAutumnAfter','09-26'],['national','10-01','10-02'],
   ['doubleNinth','10-18'],['allSouls','11-02'],['immaculate','12-08'],['macau','12-20'],['solstice','12-22'],
   ['christmasEve','12-24'],['christmas','12-25']],
  2027:[['newYear','01-01'],['spring','02-06','02-08'],['goodFriday','03-26'],['easterEve','03-27'],['qingming','04-05'],
   ['labour','05-01'],['buddha','05-13'],['dragonBoat','06-09'],['midAutumnAfter','09-16'],['national','10-01','10-02'],
   ['doubleNinth','10-08'],['allSouls','11-02'],['immaculate','12-08'],['macau','12-20'],['solstice','12-22'],
   ['christmasEve','12-24'],['christmas','12-25']],
 },
};

function regionCode(holidays,location){
 const region=location.region?.trim().toLowerCase();
 if(!region)return;
 return Object.entries(holidays.getStates(location.countryCode)||{})
  .find(([code,name])=>[code.toLowerCase(),name.toLowerCase()].includes(region))?.[0];
}

export function localHolidays(location,{year,language}={}){
 const country=location?.countryCode||'';
 if(!/^[A-Z]{2}$/.test(country)||!Number.isInteger(year)||year<1900||year>2100)
  return {country,available:false,days:{}};
 const lang=Object.hasOwn(languageCodes,language)?languageCodes[language]:'en';
 const key=JSON.stringify([country,location.region,year,lang]);
 if(calendarCache.has(key))return calendarCache.get(key);
 const days={};
 const add=(date,name)=>{
  const day=days[date]??=[];
  if(!day.includes(name))day.push(name);
 };
 const schedule=schedules[country]?.[year];
 let available=!!schedule;
 if(schedule){
  const nameIndex=lang==='zh'?0:lang==='jp'?2:1;
  for(const [name,start,end=start] of schedule)
   for(let date=Date.parse(year+'-'+start);date<=Date.parse(year+'-'+end);date+=dayMs)
    add(dateKey(date),names[name][nameIndex]);
 }else{
  const holidays=new Holidays();
  available=Object.hasOwn(holidays.getCountries(),country)&&holidays.init(country,regionCode(holidays,location),undefined,{types:['public']});
  if(available)for(const holiday of holidays.getHolidays(year,lang)){
   const date=holiday.date.slice(0,10);
   if(country==='CN'&&['03-08','05-04','06-01','08-01'].includes(date.slice(5)))continue;
   const count=Math.min(14,Math.ceil((holiday.end-holiday.start)/dayMs));
   for(let offset=0;offset<count;offset++)add(dateKey(Date.parse(date)+offset*dayMs),holiday.name);
  }
 }
 const result={country,available,days};
 if(calendarCache.size>=24)calendarCache.delete(calendarCache.keys().next().value);
 calendarCache.set(key,result);
 return result;
}
