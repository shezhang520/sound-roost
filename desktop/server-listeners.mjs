import https from 'node:https';

// One TLS listener per local TCP port. Each role keeps its own lifetime and
// the channel keeps its own room-scoped listener identity for media checks.
export class ServerListeners {
 constructor(service){this.service=service;this.entries=new Map()}

 async attach(port,role,handler){
  await this.service.identity();
  let entry=this.entries.get(port);
  if(!entry){
   entry={};
   const server=entry.server=https.createServer({
    key:this.service.key,cert:this.service.cert,minVersion:'TLSv1.2',
   },(req,res)=>{
    const pathname=req.url?.split('?')[0];
    const mainRoute=pathname==='/v1'||pathname==='/main/info'||pathname==='/health'||pathname?.startsWith('/updates/');
    const route=entry.main&&(mainRoute||!entry.channel)?entry.main:entry.channel;
    if(route)route.request(req,res);
    else{res.writeHead(503);res.end();}
   });
   server.requestTimeout=0;
   server.headersTimeout=10000;
   server.on('upgrade',(req,socket,head)=>{
    const channel=entry.channel;
    if(!channel){socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');return;}
    channel.sockets.add(socket);
    socket.once('close',()=>channel.sockets.delete(socket));
    channel.upgrade(req,socket,head);
   });
   this.entries.set(port,entry);
   entry.ready=new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,this.service.listenHost,()=>{server.off('error',reject);server.on('error',()=>{});resolve()});
   });
  }
  if(entry[role])throw Object.assign(Error('此端口已经在监听同一类服务'),{code:'EADDRINUSE'});
  entry[role]=handler;
  try{await entry.ready;}catch(error){
   if(this.entries.get(port)===entry)this.entries.delete(port);
   throw error;
  }
  entry.server.maxConnections=entry.channel?Infinity:128;
  return {server:entry.server,close:async()=>{
   if(entry[role]!==handler)return;
   delete entry[role];
   for(const socket of handler.sockets||[])socket.destroy();
   if(entry.main||entry.channel){entry.server.maxConnections=entry.channel?Infinity:128;return;}
   this.entries.delete(port);
   entry.server.closeAllConnections();
   await new Promise(resolve=>entry.server.close(resolve));
  }};
 }
}
