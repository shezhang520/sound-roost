export async function acquireCamera(id=''){
 const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...(id?{deviceId:{exact:id}}:{}),width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:24,max:30}}});
 for(const track of stream.getVideoTracks())track.contentHint='motion';
 return stream;
}
export async function listCameras(){return(await navigator.mediaDevices.enumerateDevices()).filter(device=>device.kind==='videoinput')}
export function stopCameraStream(stream){stream?.getTracks().forEach(track=>{track.onended=null;track.stop()})}
