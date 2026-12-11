export type Point={x:number,y:number};
export type Bounds={x:number,y:number,w:number,h:number};
export type MarkKind='rect'|'ellipse'|'arrow'|'pen'|'mosaic'|'text';
export type Mark={kind:MarkKind,start:Point,end:Point,color:string,width:number,points?:Point[],text?:string};
export type Edit={marks:Mark[],crop:Bounds|null};
export const emptyEdit:Edit={marks:[],crop:null};

export function box(a:Point,b:Point):Bounds{
 return {x:Math.round(Math.min(a.x,b.x)),y:Math.round(Math.min(a.y,b.y)),w:Math.round(Math.abs(a.x-b.x)),h:Math.round(Math.abs(a.y-b.y))};
}

function drawMark(context:CanvasRenderingContext2D,mark:Mark){
 const {kind,start,end,color,width}=mark;
 const area=box(start,end);
 context.save();
 context.strokeStyle=color;
 context.fillStyle=color;
 context.lineWidth=width;
 context.lineCap='round';
 context.lineJoin='round';
 context.beginPath();
 switch(kind){
  case 'rect':
   context.strokeRect(area.x,area.y,area.w,area.h);
   break;
  case 'ellipse':
   context.ellipse(area.x+area.w/2,area.y+area.h/2,area.w/2,area.h/2,0,0,2*Math.PI);
   context.stroke();
   break;
  case 'arrow':{
   context.moveTo(start.x,start.y);
   context.lineTo(end.x,end.y);
   context.stroke();
   const angle=Math.atan2(end.y-start.y,end.x-start.x);
   const length=Math.min(Math.hypot(end.y-start.y,end.x-start.x)*.6,Math.max(14,width*3.4));
   context.beginPath();
   context.moveTo(end.x,end.y);
   context.lineTo(end.x-length*Math.cos(angle-.55),end.y-length*Math.sin(angle-.55));
   context.lineTo(end.x-length*Math.cos(angle+.55),end.y-length*Math.sin(angle+.55));
   context.closePath();
   context.fill();
   break;
  }
  case 'pen':
   context.moveTo(start.x,start.y);
   for(const point of mark.points||[])context.lineTo(point.x,point.y);
   if((mark.points?.length||0)<=1){
    context.arc(start.x,start.y,width/2,0,2*Math.PI);
    context.fill();
   }else context.stroke();
   break;
  case 'mosaic':
   if(area.w&&area.h){
    const cell=Math.max(8,width*3),sample=document.createElement('canvas');
    sample.width=Math.ceil(area.w/cell);sample.height=Math.ceil(area.h/cell);
    sample.getContext('2d')?.drawImage(context.canvas,area.x,area.y,area.w,area.h,0,0,sample.width,sample.height);
    context.imageSmoothingEnabled=false;
    context.drawImage(sample,0,0,sample.width,sample.height,area.x,area.y,area.w,area.h);
   }
   break;
  case 'text':{
   const size=Math.max(18,width*5);
   context.font='600 '+size+'px "Segoe UI", "Microsoft YaHei UI", sans-serif';
   context.textBaseline='top';
   context.fillText(mark.text||'',start.x,start.y);
   break;
  }
 }
 context.restore();
}

export function drawImageEdit(canvas:HTMLCanvasElement,image:HTMLImageElement,edit:Edit,draft?:Mark){
 const {naturalWidth:width,naturalHeight:height}=image;
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
 const context=canvas.getContext('2d');
 if(!context)return;
 context.clearRect(0,0,width,height);
 context.drawImage(image,0,0);
 for(const mark of edit.marks)drawMark(context,mark);
 if(draft)drawMark(context,draft);
}

export function editedImage(image:HTMLImageElement,edit:Edit){
 const canvas=document.createElement('canvas');
 drawImageEdit(canvas,image,edit);
 const crop=edit.crop;
 if(!crop)return canvas;
 const result=document.createElement('canvas');
 result.width=crop.w;result.height=crop.h;
 result.getContext('2d')?.drawImage(canvas,crop.x,crop.y,crop.w,crop.h,0,0,crop.w,crop.h);
 return result;
}
