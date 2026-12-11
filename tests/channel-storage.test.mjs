import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, mkdir, realpath, readdir, rm} from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {test} from 'node:test';
import {DesktopService} from '../desktop/service.mjs';
import {DedicatedServer} from '../desktop/dedicated.mjs';

const MiB=1024*1024;
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aO1sAAAAASUVORK5CYII=','base64');
const repo=path.resolve('.');
await mkdir('.sites-runtime',{recursive:true});
const home=await realpath('.sites-runtime');

async function freePort(){
 const listener=net.createServer();
 await new Promise((resolve,reject)=>listener.once('error',reject).listen(0,'127.0.0.1',resolve));
 const port=listener.address().port;
 await new Promise(resolve=>listener.close(resolve));
 return port;
}

function sandbox(run){
 return async()=>{
  const directory=await mkdtemp(path.join(home,'channel-file-check-')),services=[];
  async function client(name){
   const service=new DesktopService({root:repo,dataDir:path.join(directory,name),port:0,listenHost:'127.0.0.1',vault:{read:()=>null}});
   service.identities.vault={read:()=>null,save:()=>{}};
   services.push(service);
   await service.startGateway();
   const origin=service.gatewayOrigin;
   function request(route,init={}){
    return fetch(origin+'/api/'+route,{...init,headers:{Origin:origin,...init.headers}});
   }
   async function json(route,body,status=200){
    const response=await request(route,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const value=await response.json();
    assert.equal(response.status,status,route+' '+JSON.stringify(value).slice(0,250));
    return value;
   }
   async function upload(room,name,bytes,options={},status=200){
    const response=await request('files/upload?'+new URLSearchParams({room,name,...options}),{method:'POST',body:bytes,headers:{'Content-Type':'application/octet-stream'}});
    const value=await response.json();
    assert.equal(response.status,status,JSON.stringify(value).slice(0,250));
    return value;
   }
   const {user}=await json('auth/register',{name,email:name+'@example.test',password:'test-password'});
   return {service,user,request,json,upload};
  }
  async function dedicated(name){
   const server=new DedicatedServer({root:repo,dataDir:path.join(directory,name),port:0,listenHost:'127.0.0.1',vault:{read:()=>null}});
   services.push(server);
   await server.start();
   return server;
  }
  try{await run({client,dedicated,directory});}
  finally{
   for(const service of services.reverse())await service.close();
   const actual=await realpath(directory);
   if(path.dirname(actual)===home&&path.basename(actual).startsWith('channel-file-check-'))await rm(actual,{recursive:true,force:true});
  }
 };
}

async function visit(host,guest,room){
 const invite=await host.service.getInvite(room.code,'lan','127.0.0.1');
 await guest.service.connect(invite.inviteCode);
 await guest.json('rooms/join',{code:room.code});
 const guestPeer=randomUUID();
 await guest.json('room/enter',{room:room.id,peer:guestPeer,protocol:3});
 return guestPeer;
}

test('sender-only shares register without writing original bytes on the host and require an online source',sandbox(async({client})=>{
 const host=await client('host'),guest=await client('sender');
 const {room}=await host.json('rooms',{name:'Sender storage',network_mode:'lan',fileQuotaBytes:MiB,fileUploadKBps:256});
 await visit(host,guest,room);
 const before=await guest.json('files/source-mode?room='+room.id);
 assert.equal(before.origin,'sender');
 assert.equal(before.uploadKBps,256);
 assert.equal(before.usage.remaining,MiB);
 const tooLarge=await guest.upload(room.id,'oversize.bin',Buffer.alloc(2*MiB),{},507);
 assert.match(tooLarge.error,/群文件空间已满/);
 const original=Buffer.alloc(128*1024,0xa9);
 const {file}=await guest.upload(room.id,'member.bin',original);
 assert.equal(file.senderSource,true);
 assert.equal(file.archived,false);
 const row=host.service.db.prepare('SELECT relative_path FROM attachments WHERE id=?').get(file.id);
 assert.equal(row.relative_path,'');
 assert.deepEqual(await readdir(host.service.files.uploadDirectory(room.id).folder),[]);
 const listing=await host.json('files/list?room='+room.id+'&folder=');
 assert.deepEqual(listing.storage.usage,{quota:MiB,used:original.length,count:1,remaining:MiB-original.length});
 await guest.service.fileSources.poll();
 const response=await host.request('files/'+file.id);
 assert.equal(response.status,200);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),original);
 await guest.service.close();
 host.service.fileSources.pollers.clear();
 const unavailable=await host.request('files/'+file.id,{method:'HEAD'});
 assert.equal(unavailable.status,503);
 assert.equal((await host.json('files/list?room='+room.id)).files[0].id,file.id);
}));

test('grouped draft publication is atomic and local chat survives server relay expiry',sandbox(async({client,directory})=>{
 const host=await client('owner'),guest=await client('reader');
 const folder=path.join(directory,'chosen-files');await mkdir(folder);
 const {room}=await host.json('rooms',{name:'Local copies',network_mode:'lan',fileOrigin:'host',fileLocalPath:folder,fileQuotaBytes:2*MiB,fileUploadKBps:64});
 const hostPeer=randomUUID();await host.json('room/enter',{room:room.id,peer:hostPeer,protocol:3});
 const guestPeer=await visit(host,guest,room);
 const config=await host.json('room/storage?room='+room.id);
 assert.equal(config.origin,'host');
 assert.ok(config.path.startsWith(folder+path.sep));
 const started=Date.now(),limited=await guest.upload(room.id,'paced.bin',Buffer.alloc(128*1024,0x17));
 assert.equal(limited.file.senderSource,undefined);
 assert.ok(Date.now()-started>1400,'upload limiter sustained the configured rate');
 const draft=randomUUID(),first=await host.upload(room.id,'one.png',pixel,{draft}),second=await host.upload(room.id,'two.png',pixel,{draft});
 assert.equal(first.message,undefined);
 assert.equal((await guest.request('files/'+first.file.id)).status,404);
 assert.equal((await guest.json('files/list?room='+room.id)).files.length,1);
 await guest.json('room/message',{room:room.id,peer:guestPeer,text:'forged draft',imageDraft:{id:draft,files:[first.file.id]}},409);
 const message={room:room.id,peer:hostPeer,text:'two pictures with text',imageDraft:{id:draft,files:[first.file.id,second.file.id]}};
 const saved=await host.json('room/message',message);
 assert.equal((await host.json('room/message',message)).id,saved.id);
 let history=await guest.json('room/history?room='+room.id);
 const row=history.messages.find(entry=>entry.id===saved.id);
 assert.equal(row.data.text,message.text);
 assert.deepEqual(row.data.attachments.map(file=>file.id),message.imageDraft.files);
 await host.json('files/retention',{id:second.file.id,permanent:true});
 history=await guest.json('room/history?room='+room.id);
 const [a,b]=history.messages.find(entry=>entry.id===saved.id).data.attachments;
 assert.equal(a.permanent,false);assert.equal(b.permanent,true);
 await host.json('room/storage',{room:room.id,mode:'local'});
 const relayed=await host.json('room/message',{room:room.id,peer:hostPeer,text:'kept on the reader computer'});
 assert.ok((await guest.json('room/history?room='+room.id)).messages.some(row=>row.id===relayed.id));
 host.service.files.sweep(Date.now()+61*60000);
 assert.ok(!host.service.db.prepare('SELECT 1 FROM events WHERE id=?').get(relayed.id));
 assert.ok((await guest.json('room/history?room='+room.id)).messages.some(row=>row.id===relayed.id));
 await host.json('room/history/clear',{room:room.id,confirmed:true});
 assert.ok(!(await guest.json('room/history?room='+room.id)).messages.some(row=>row.id===relayed.id));
}));

test('an independent server receives originals and serves offline downloads directly',sandbox(async({client,dedicated})=>{
 const independent=await dedicated('archive');
 const port=await freePort();
 const {room:archiveRoom}=await independent.createRoom({name:'Archive machine',port,address:'127.0.0.1',fileQuotaBytes:2*MiB,fileUploadKBps:1024});
 const {code}=await independent.archiveCode({room:archiveRoom.id});
 const host=await client('host'),sender=await client('sender'),reader=await client('reader');
 const {room}=await host.json('rooms',{name:'Separate archive',network_mode:'lan',fileQuotaBytes:MiB,archiveCode:code,fileUploadKBps:1024});
 await visit(host,sender,room);
 await visit(host,reader,room);
 const original=Buffer.from('original bytes on a separate machine');
 const {file}=await sender.upload(room.id,'offline.bin',original);
 assert.equal(file.archived,true);
 assert.deepEqual(await readdir(host.service.files.uploadDirectory(room.id).folder),[]);
 assert.equal(independent.service.files.fileUsage(archiveRoom.id).used,original.length);
 await sender.service.close();
 const response=await reader.request('files/'+file.id);
 assert.equal(response.status,200);
 assert.match(response.headers.get('content-disposition'),/offline\.bin/);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),original);
 const limited=await reader.request('files/'+file.id,{headers:{Range:'bytes=2-5'}});
 assert.equal(limited.status,206);assert.deepEqual(Buffer.from(await limited.arrayBuffer()),original.subarray(2,6));
 await host.json('files/delete',{id:file.id});
 for(let attempt=0;attempt<20&&independent.service.files.fileUsage(archiveRoom.id).used;attempt++)await delay(100);
 assert.equal(independent.service.files.fileUsage(archiveRoom.id).used,0);
}));
