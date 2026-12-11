export const noticeFonts=['system','sans','serif','mono'];
export const noticeColors=['default','amber','green','blue','lavender','rose'];
export const noticeSizes=[12,14,16,18,22,26,32];
export const defaultNoticeStyle={face:'system',color:'default',size:14,bold:false};
export const maxNoticeRuns=180;

export function noticeFormatting(input,length){
 if(!Array.isArray(input)||input.length>maxNoticeRuns)throw Error('公告文字格式过多或无效');
 let end=0;
 return input.map(run=>{
  const {from,to,style}=run||{};
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<end||to<=from||to>length||
     !style||!noticeFonts.includes(style.face)||!noticeColors.includes(style.color)||
     !noticeSizes.includes(style.size)||typeof style.bold!=='boolean')throw Error('公告文字格式过多或无效');
  const {face,color,size,bold}=style;
  end=to;
  return {from,to,style:{face,color,size,bold}};
 });
}

export function readNoticeFormatting(value,length){
 try{return noticeFormatting(typeof value==='string'?JSON.parse(value):value??[],length)}
 catch{return []}
}

export function trimNoticeFormatting(runs,start,length){
 return runs.filter(run=>run.to>start&&run.from<start+length)
  .map(run=>({...run,from:Math.max(0,run.from-start),to:Math.min(length,run.to-start)}));
}
