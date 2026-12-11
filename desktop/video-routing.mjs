import {availableLiveQuality,defaultLiveQuality} from '../lib/media-quality.mjs';

export function requestedLiveProfile(receiver,sender,stream){
 return receiver.liveViews?.get(sender+':'+stream)||defaultLiveQuality(stream);
}

export function chooseLivePacket(receiver,sender,header,profiles){
 const key=sender+':'+header.stream;
 const wanted=availableLiveQuality(requestedLiveProfile(receiver,sender,header.stream),profiles||[]);
 receiver.liveRoutes||=new Map();
 const old=receiver.liveRoutes.get(key);
 const sameEpoch=old&&old.epoch===header.epoch;
 const continuing=sameEpoch&&old.quality===header.liveQuality;
 if(sameEpoch&&(header.timestamp<old.timestamp||header.timestamp===old.timestamp&&continuing))return false;
 // Keep the old picture live until a keyframe for the new tier is ready.
 if(!continuing&&(header.liveQuality!==wanted||header.type!=='key'))return false;
 if(receiver.liveRoutes.size>=512&&!old)receiver.liveRoutes.delete(receiver.liveRoutes.keys().next().value);
 receiver.liveRoutes.set(key,{epoch:header.epoch,quality:header.liveQuality,timestamp:header.timestamp});
 return true;
}
