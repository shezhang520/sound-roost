import type {ChannelFile} from './client-files';
import {videoFormat} from './attachment-kind.mjs';

export const isVideoAttachment=(file:ChannelFile)=>!file.image&&(file.video===true||!!videoFormat(file.name));
export type ViewerFile=ChannelFile & {preview?:string,thumb?:string,actions?:string};
export function attachmentPreviewURL(file:ViewerFile,kind:'thumb'|'image'|'video'){
 if(file.actions)return (kind==='thumb'?file.thumb:file.preview)||'';
 if(file.url.startsWith('/api/files/'))return file.url+'/preview/'+(kind==='video'?'index.m3u8':kind);
 if(!file.url.startsWith('/desktop/friends/file?'))return '';
 const query=new URLSearchParams(file.url.split('?',2)[1]);
 query.set('kind',kind);
 return '/desktop/friends/preview?'+query;
}

export function canvasBlob(canvas:HTMLCanvasElement,type='image/jpeg',quality=.86){
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法生成图片')),type,quality));
}
export async function makeFriendImagePreviews(file:File){
 if(!/^image\/(?:jpeg|png|gif|webp|bmp)$/.test(file.type)&&!(/\.(?:jpe?g|png|gif|webp|bmp)$/i.test(file.name)))return {};
 if(file.size>32*1024*1024)return {};
 let source:ImageBitmap|undefined;
 try{
  source=await createImageBitmap(file);
  if(source.width*source.height>40000000)return {};
  const image=source,canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  if(!context)return {};
  const ctx=context;
  async function resized(edge:number,quality:number,budget:number){
   for(const factor of [1,.72,.5]){
    const scale=Math.min(1,edge*factor/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
    ctx.fillStyle='#f2f4f0';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await canvasBlob(canvas,'image/jpeg',quality);
    if(blob.size<=budget)return blob;
   }
  }
  const thumb=await resized(240,.56,12000),preview=await resized(1280,.76,220000);
  return {thumb,image:preview};
 }catch{return {}}
 finally{source?.close()}
}
