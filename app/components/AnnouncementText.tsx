import {readNoticeFormatting} from '../../lib/announcement-format.mjs';

const fonts={
 system:'inherit',
 sans:'"Segoe UI", "Microsoft YaHei", "Yu Gothic UI", sans-serif',
 serif:'Georgia, "SimSun", "Yu Mincho", serif',
 mono:'Consolas, "Microsoft YaHei Mono", monospace'
};
const colors={default:'inherit',amber:'#f5d292',green:'#c6ec9c',blue:'#a9d4ef',lavender:'#d9c5f3',rose:'#f1b6ba'};
export type NoticeStyle={face:keyof typeof fonts,color:keyof typeof colors,size:number,bold:boolean};
export type NoticeRun={from:number,to:number,style:NoticeStyle};

export function AnnouncementText({content,formatting}:{content:string,formatting?:unknown}){
 const runs=readNoticeFormatting(formatting,content.length) as NoticeRun[];
 let start=0;
 return <span className="announcement-text">{runs.map(({from,to,style})=>{
  const before=content.slice(start,from);
  start=to;
  return <span key={from}>{before}<span style={{fontFamily:fonts[style.face],color:colors[style.color],fontSize:style.size,fontWeight:style.bold?700:400}}>{content.slice(from,to)}</span></span>;
 })}{content.slice(start)}</span>;
}
