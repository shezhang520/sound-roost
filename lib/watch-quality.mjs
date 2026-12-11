// Bilibili quality IDs describe the encoded tier, not always the pixel height
// (cinema crops can be 1920 x 800). Never invent an unreturned rendition.
export function watchLevelQuality(level){
 const named=/^(360|480|720|1080|1440|2160|4320)p$/.exec(String(level.name||level.attrs?.NAME||''));
 if(named)return Number(named[1]);
 const byID={16:360,32:480,64:720,74:720,80:1080,112:1080,116:1080,120:2160,127:4320}[Number(level.id)];
 if(byID&&level.bilibili)return byID;
 const h=Number(level.height)||0,w=Number(level.width)||0;
 if(!h)return 0;
 const tiers=[360,480,720,1080,1440,2160,4320];
 // Match a standard long edge for letterboxed/cropped widescreen sources.
 const wide=[[640,360],[854,480],[1280,720],[1920,1080],[2560,1440],[3840,2160],[7680,4320]].find(([width,height])=>Math.abs(w-width)<=4&&h<=height&&h>=height*.55);
 return wide?.[1]||tiers.find(v=>Math.abs(h-v)<=8)||h;
}

// Recommend a rendition that the measured media path can keep ahead of.
// This only selects a suggestion. Applying it requires the viewer's action.
export function lowerWatchQuality(levels,index,bps,ahead){
 const level=levels[index],current=level&&watchLevelQuality(level);
 if(!current||!Number.isFinite(bps)||bps<=0||ahead>=8||bps>=(level.bitrate||0)*.9)return 0;
 const lower=levels.map(item=>({quality:watchLevelQuality(item),bitrate:item.bitrate}))
  .filter(item=>item.quality>0&&item.quality<current&&item.bitrate>0);
 lower.sort((a,b)=>b.quality-a.quality||a.bitrate-b.bitrate);
 return (lower.find(item=>item.bitrate<=bps*.8)||lower.at(-1))?.quality||0;
}
