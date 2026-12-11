import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import {compactInvitePattern} from '../lib/channel-invite.mjs';

const IPv4=1,TUNNEL=2,LONG_ROOM=4,DEFAULT_HTTPS_PORT=8,QUICK_TUNNEL_HOST=16;
const quickSuffix='.trycloudflare.com';
const dnsLabel=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const checksum=(version,mode,payload)=>createHash('sha256').update(version==='4'?mode:version+mode).update(payload).digest().subarray(0,3);

export function compactInvite({address,port,fp,code,transport},mode){
 const ip=isIP(address)===4,tunnel=transport==='tunnel',defaultPort=tunnel&&Number(port)===443;
 const label=tunnel&&address.toLowerCase().endsWith(quickSuffix)?address.slice(0,-quickSuffix.length):'';
 const quick=dnsLabel.test(label);
 const host=ip?Buffer.from(address.split('.').map(Number)):Buffer.from(quick?label:address,'utf8');
 const pin=Buffer.from(fp,'hex').subarray(0,16),room=Buffer.from(code,'hex');
 const prefix=Buffer.alloc(defaultPort?1:3);
 prefix[0]=(ip?IPv4:0)|(tunnel?TUNNEL:0)|(room.length===16?LONG_ROOM:0)|
  (defaultPort?DEFAULT_HTTPS_PORT:0)|(quick?QUICK_TUNNEL_HOST:0);
 if(!defaultPort)prefix.writeUInt16BE(port,1);
 const payload=Buffer.concat([prefix,pin,room,host]);
 return 'TP5-'+mode+'-'+Buffer.concat([payload,checksum('5',mode,payload)]).toString('base64url');
}

export function readCompactInvite(text){
 const match=compactInvitePattern.exec(text);
 if(!match)throw Error('短邀请码格式不完整');
 const [,version,kind,encoded]=match,mode=kind.toUpperCase(),bytes=Buffer.from(encoded,'base64url'),payload=bytes.subarray(0,-3);
 if(bytes.toString('base64url')!==encoded||!checksum(version,mode,payload).equals(bytes.subarray(-3)))throw Error('短邀请码校验失败，请重新复制');
 const flags=payload[0],ip=!!(flags&IPv4),tunnel=!!(flags&TUNNEL),old=version==='4';
 const defaultPort=!!(flags&DEFAULT_HTTPS_PORT),quick=!!(flags&QUICK_TUNNEL_HOST);
 const pinStart=defaultPort?1:3,pinEnd=pinStart+(old&&tunnel?32:16),roomEnd=pinEnd+(flags&LONG_ROOM?16:5);
 const host=payload.subarray(roomEnd);
 if(flags>(old?7:31)||(!tunnel&&(defaultPort||quick))||(ip&&(quick||host.length!==4))||!host.length||host.length>253)throw Error('短邀请码格式无效');
 const port=defaultPort?443:payload.readUInt16BE(1);
 if(!port)throw Error('短邀请码格式无效');
 const label=ip?Array.from(host).join('.'):host.toString('utf8');
 if(quick&&!dnsLabel.test(label))throw Error('短邀请码的入口无效');
 const address=quick?label+quickSuffix:label;
 if(/[\s\/@?#\\%]/.test(address)||!isIP(address)&&!/^[a-z0-9.-]{1,253}$/i.test(address))throw Error('短邀请码的入口无效');
 return {address,port,fp:payload.subarray(pinStart,pinEnd).toString('hex').toUpperCase(),code:payload.subarray(pinEnd,roomEnd).toString('hex').toUpperCase(),
  ...(tunnel?{transport:'tunnel'}:{}),...(!old||!tunnel?{shortPin:true}:{})};
}
