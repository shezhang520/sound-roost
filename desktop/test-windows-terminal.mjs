import assert from 'node:assert/strict';
import {spawn,execFileSync,spawnSync} from 'node:child_process';
import {createHash,generateKeyPairSync,randomBytes,randomUUID,sign} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import {StringDecoder} from 'node:string_decoder';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from '../linux/node_modules/playwright-core/index.mjs';
import {WebSocket} from './node_modules/ws/wrapper.mjs';

const artifacts=process.argv.slice(2);
if(!artifacts.length)throw Error('Pass the full path to each Windows command-line ZIP');
const repo=fileURLToPath(new URL('..',import.meta.url));
const scratchBase=await realpath(path.join(repo,'.sites-runtime'));
const scratch=await mkdtemp(path.join(scratchBase,'win-terminal-test-'));
const results=[];
const agent=new https.Agent({keepAlive:true,rejectUnauthorized:false}); // The test opens only its own local self-signed fixture.
const MiB=1024*1024;
async function freePort(){
 const listener=net.createServer();
 await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve);});
 const port=listener.address().port;
 await new Promise(resolve=>listener.close(resolve));
 return port;
}
async function tls(port,route,{data,body,cookie,headers={}}={}){
 if(data!==undefined)body=Buffer.from(JSON.stringify(data));
 return new Promise((resolve,reject)=>{
  const req=https.request({hostname:'127.0.0.1',port,agent,path:route,method:body?'POST':'GET',
   headers:{...(body?{'Content-Length':body.length,'Content-Type':data===undefined?'application/octet-stream':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...headers}},res=>{
   const bytes=[];
   res.on('data',data=>bytes.push(data));res.once('error',reject);res.once('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(bytes)}));
  });
  req.once('error',reject);req.setTimeout(12000,()=>req.destroy(Error('TLS request timed out')));req.end(body);
 });
}
async function upload(port,room,cookie,name,body){
 const response=await tls(port,'/api/files/upload?'+new URLSearchParams({room,name}),{cookie,body});
 assert.equal(response.status,200,response.body.toString());
 return JSON.parse(response.body).file;
}
async function portClosed(port) {
 await assert.rejects(tls(port,'/health'),error=>error.code==='ECONNREFUSED','Unexpected open listener on '+port);
}
async function start(home,processes){
 const run=spawn('cmd.exe',['/d','/c','run.bat'],{cwd:home,windowsHide:true,stdio:['pipe','pipe','pipe']});
 processes.add(run);
 let log='';
 const decoder=new StringDecoder('utf8');
 const ready=new Promise((resolve,reject)=>{
  run.stdout.on('data',value=>{
   log+=decoder.write(value);
   const match=log.match(/http:\/\/127\.0\.0\.1:\d+\/#([A-Za-z0-9_-]{43})/);
   if(match)resolve({run,url:match[0],origin:new URL(match[0]).origin,key:match[1],log:()=>log});
  });
  run.stderr.on('data',value=>log+=value.toString());
  run.once('exit',code=>reject(Error('run.bat exited '+code+'\n'+log)));
  run.once('error',reject);
 });
 let timer;
 try{return await Promise.race([ready,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error(log||'run.bat startup timed out')),18000);})]);}
 finally{clearTimeout(timer);}
}
async function panel(service,route,options={}){
 const {data,body,authorize=true,headers={}}=options,method=data!==undefined||body?'POST':'GET';
 const response=await fetch(service.origin+route,{method,headers:{...(authorize?{Authorization:'Bearer '+service.key}:{}),
  ...(method==='POST'?{Origin:service.origin}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},
  body:data===undefined?body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
 return response;
}
async function rpc(service,method,...args){
 const response=await panel(service,'/panel/api/rpc',{data:{method,args}});
 const value=await response.json();
 assert.equal(response.status,200,JSON.stringify(value));
 return value;
}
async function stop(service){
 const closed=once(service.run,'exit',{signal:AbortSignal.timeout(12000)});
 assert.equal((await panel(service,'/panel/api/stop',{data:{}})).status,200);
 assert.deepEqual(await closed,[0,null]);
}
async function connectPeer(port,room,connections){
 const peer=randomUUID(),get=async(route,data,cookie)=>tls(port,'/api/'+route,{data,cookie});
 const create=await get('auth/register',{name:'Windows 测试',email:peer+'@example.test',password:'temporary-test-password'});
 assert.equal(create.status,200,create.body.toString());
 const cookie=create.headers['set-cookie'][0].split(';')[0];
 assert.equal((await get('rooms/join',{code:room.code},cookie)).status,200);
 const enter=await get('room/enter',{room:room.id,peer,protocol:3},cookie);
 assert.equal(enter.status,200,enter.body.toString());
 const ws=new WebSocket('wss://127.0.0.1:'+port+'/media?'+new URLSearchParams({room:room.id,peer}),{headers:{Cookie:cookie},rejectUnauthorized:false,handshakeTimeout:5000});
 connections.add(ws);
 await once(ws,'open',{signal:AbortSignal.timeout(6000)});
 return {peer,cookie,ws};
}
function packet(peer,stream){
 const kind=stream==='screen'?'video':'audio';
 const head=Buffer.from(JSON.stringify({
  peer,stream,kind,type:'key',timestamp:0,duration:20000,epoch:randomUUID(),
  config:kind==='video'?{codec:'vp8',codedWidth:320,codedHeight:240}:{codec:'opus',sampleRate:48000,numberOfChannels:1}
 }));
 const length=Buffer.alloc(4);length.writeUInt32BE(head.length);
 return Buffer.concat([length,head,Buffer.from([0xf8,0xff,0xfe])]);
}
async function relay(a,b,stream){
 const frame=packet(a.peer,stream);
 const received=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{b.ws.off('message',onMessage);reject(Error('Missing '+stream+' packet'));},4500);
  function onMessage(value,binary){
   if(!binary)return;
   clearTimeout(timeout);b.ws.off('message',onMessage);resolve(value);
  }
  b.ws.on('message',onMessage);
 });
 a.ws.send(frame);
 assert.deepEqual(await received,frame);
}
async function friendTraffic(port){
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const publicValue=publicKey.export({format:'jwk'}).x;
 const signed=Array.from({length:24},(_,i)=>{
  const e={publicKey:publicValue,nonce:randomBytes(24).toString('hex'),at:Date.now(),action:'heartbeat',data:{name:'压力验证 '+i}};
  e.signature=sign(null,Buffer.from(JSON.stringify([e.publicKey,e.nonce,e.at,e.action,e.data])),privateKey).toString('base64url');
  return e;
 });
 const replies=await Promise.all(signed.map(data=>tls(port,'/v1',{data})));
 assert.deepEqual(replies.map(value=>value.status),Array(24).fill(200));
 assert.equal((await tls(port,'/v1',{data:signed[0]})).status,409);
 assert.equal((await tls(port,'/v1',{data:{...signed[0],nonce:randomBytes(24).toString('hex')}})).status,401);
}
async function tryPackage(zip,index){
 const home=path.join(scratch,'测试 发行 '+index);
 await mkdir(home);
 execFileSync('python',['-c','import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',path.resolve(zip),home]);
 const processes=new Set(),connections=new Set();
 let browser,blocker;
 try {
  const service=await start(home,processes);
  const {origin,url}=service;
  const check=await panel(service,'/panel/api/session',{authorize:false});
  assert.equal(check.status,401);
  assert.equal((await panel(service,'/desktop-bridge.js',{authorize:false})).status,401);
  const wrongHost=await new Promise((resolve,reject)=>{
   http.get(origin+'/panel/api/session',{headers:{Host:'evil.example.test',Authorization:'Bearer '+service.key}},res=>{
    res.resume();resolve(res.statusCode);
   }).on('error',reject);
  });
  assert.equal(wrongHost,403);
  assert.equal((await panel(service,'/panel/api/rpc',{data:{method:'serverStart'},headers:{Origin:'http://127.0.0.1:9090'}})).status,403);
  assert.equal((await panel(service,'/panel/api/rpc',{data:{method:'serverStart'},authorize:false})).status,401);
  const before=await rpc(service,'serverStatus');
  assert.equal(before.activationPending,true);
  assert.equal(before.mainService.running,false);
  await rpc(service,'languagePreference',{language:'zh-CN'});
  const ports=await Promise.all(Array.from({length:9},freePort));
  const [main,otherMain,port,udp,extra,remotePort,unusedPort,mappedRemote,fixedLocal]=ports;
  assert.equal(new Set(ports).size,ports.length);
  await Promise.all([remotePort,unusedPort].map(portClosed));

  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
   args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:900},acceptDownloads:true});
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  page.setDefaultTimeout(7000);
  await page.goto(url);
  const setup=page.getByRole('region',{name:'启动服务'});
  await setup.getByRole('button',{name:'保存并运行'}).waitFor();
  assert.equal(page.url(),origin+'/');
  if(index===0)await page.screenshot({path:path.join(scratchBase,'windows-terminal-setup.png'),animations:'disabled'});
  for(const name of ['机器人库','安全管理','服务器账号','文件管理','全局设置'])
   assert.ok(await page.locator('aside').getByRole('button',{name,exact:true}).count(),name);
  await setup.getByRole('button',{name:'主服务端口'}).click();
  const setMain=async n=>{
   await page.locator('input[name=address]').fill('127.0.0.1');
   await page.locator('input[name=port]').fill(String(n));
   await page.locator('input[name=externalPort]').fill(String(n));
  };
  await setMain(main);
  await page.getByRole('button',{name:'保存设置',exact:true}).click();
  await page.getByRole('status').filter({hasText:'设置已保存'}).waitFor();
  await setup.getByRole('button',{name:'新建频道',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.locator('input[name=name]').fill('命令行开服测试');
  await dialog.locator('input[name=address]').fill('127.0.0.1');
  await dialog.locator('input[name=port]').fill(String(port));
  await dialog.locator('input[name=externalPort]').fill(String(port));
  await dialog.locator('input[name=udpPort]').fill(String(udp));
  await dialog.locator('input[name=externalUDPPort]').fill(String(udp));
  await dialog.locator('input[name=quotaAmount]').fill('64');
  await dialog.locator('select[name=quotaUnit]').selectOption('MB');
  await dialog.locator('input[name=fileUploadKBps]').fill('8192');
  await dialog.getByRole('button',{name:'保存频道',exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  const staged=await rpc(service,'serverStatus'),room=staged.rooms[0];
  assert.equal(staged.activationPending,true);
  assert.equal(room.port,port);
  assert.equal(room.udpPort,udp);
  assert.equal(room.listening,false);
  const extraRoom=(await rpc(service,'serverCreate',{name:'第二频道',port:extra,externalPort:extra})).room;
  await rpc(service,'serverManage',{id:extraRoom.id,action:'pause'});
  await rpc(service,'serverManage',{id:extraRoom.id,action:'resume'});
  await Promise.all([main,otherMain,port,extra].map(portClosed));
  const localFiles=page.locator('aside').getByRole('button',{name:'文件管理',exact:true});
  await localFiles.click();
  await page.getByRole('button',{name:/^files/}).click();
  const testFile=path.join(home,'操作测试.txt');
  await writeFile(testFile,'test-managed-file');
  await page.locator('.linux-file-toolbar input[type=file]').setInputFiles(testFile);
  await page.getByRole('status').filter({hasText:'上传完成'}).waitFor();
  const downloadReady=page.waitForEvent('download');
  await page.getByRole('button',{name:'下载',exact:true}).click();
  const download=await downloadReady;
  assert.equal(await readFile(await download.path(),'utf8'),'test-managed-file');
  assert.equal((await panel(service,'/panel/api/files?'+new URLSearchParams({path:'files/COM1.txt'}))).status,403);
  assert.equal((await panel(service,'/panel/api/files?'+new URLSearchParams({path:'files/sample.txt:hidden'}))).status,403);
  assert.equal((await panel(service,'/panel/api/files/ticket',{data:{path:'files/../server-owner.json'}})).status,403);
  assert.equal((await panel(service,'/panel/files/download?path=files/test.txt',{authorize:false})).status,403);

  await page.locator('aside').getByRole('button',{name:'全局设置',exact:true}).click();
  const remoteForm=page.locator('.terminal-remote');
  await remoteForm.getByRole('checkbox',{name:/启用远程管理/}).check();
  await remoteForm.locator('input[name=address]').fill('map.example.test');
  await remoteForm.locator('input[name=port]').fill(String(remotePort));
  await remoteForm.locator('input[name=externalPort]').fill(String(mappedRemote));
  const adminPassword='Remote-test-only '+randomUUID();
  await remoteForm.locator('input[name=password]').fill(adminPassword);
  await remoteForm.getByRole('button',{name:'保存远程管理'}).click();
  await remoteForm.getByRole('link',{name:new RegExp(String(mappedRemote))}).waitFor();
  const remoteOrigin='https://127.0.0.1:'+remotePort;
  const remoteHost='map.example.test:'+mappedRemote;
  const remoteRequest=(route,options={})=>tls(remotePort,route,{...options,headers:{Host:remoteHost,...options.headers}});
  assert.equal((await remoteRequest('/')).status,200);
  assert.equal((await remoteRequest('/panel/api/session',{headers:{Authorization:'Bearer '+service.key}})).status,401);
  assert.equal((await remoteRequest('/panel/api/login',{data:{password:adminPassword},headers:{Origin:'https://evil.test'}})).status,403);
  assert.equal((await tls(remotePort,'/',{headers:{Host:'evil.test'}})).status,403);
  assert.ok(!(await readFile(path.join(home,'data','Mainserver','panel-auth.json'),'utf8')).includes(adminPassword));
  const remoteBrowser=await browser.newPage({ignoreHTTPSErrors:true,locale:'zh-CN'});
  await remoteBrowser.goto(remoteOrigin);
  const password=remoteBrowser.getByLabel('管理密码');
  await password.fill('invalid test password');
  await remoteBrowser.getByRole('button',{name:'登录',exact:true}).click();
  await remoteBrowser.getByText('管理员密码不正确').waitFor();
  await password.fill(adminPassword);
  await remoteBrowser.getByRole('button',{name:'登录',exact:true}).click();
  await remoteBrowser.getByRole('button',{name:'保存并运行'}).waitFor();
  assert.equal(await remoteBrowser.evaluate(async()=>(await (window.tongpin).serverStatus()).activationPending),true);
  await remoteBrowser.close();

  assert.equal(await page.locator('aside').getByRole('button',{name:'网页版',exact:true}).count(),0);
  assert.equal(await setup.getByRole('checkbox',{name:'网页版',exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>typeof window.tongpin.serverWebsiteConfigure),'undefined');

  blocker=net.createServer();
  await new Promise((resolve,reject)=>{blocker.once('error',reject);blocker.listen(extra,'0.0.0.0',resolve);});
  await setup.getByRole('button',{name:'主服务端口'}).click();
  await setMain(otherMain);
  await setup.getByRole('button',{name:'保存并运行'}).click();
  await setup.getByRole('button',{name:'重试启动'}).waitFor();
  assert.match(await setup.innerText(),/已被其他程序占用/);
  await new Promise(resolve=>blocker.close(resolve));
  blocker=null;
  await setup.getByRole('button',{name:'重试启动'}).click();
  await setup.getByText('运行服务',{exact:true}).waitFor();
  assert.equal((await rpc(service,'serverStatus')).channelsRunning,2);
  assert.equal((await tls(otherMain,'/main/info')).status,200);
  await portClosed(main);
  const toggle=async({main,channels})=>{
   for(const [name,checked] of [['主服务',main],['频道',channels]])
    await setup.getByRole('checkbox',{name,exact:true}).setChecked(checked);
   await setup.getByRole('button',{name:'保存并运行'}).click();
   await eventually(async()=>{
    const state=await rpc(service,'serverStatus');
    assert.equal(state.mainService.running,main);
    assert.equal(state.channelsRunning,channels?2:0);
    assert.equal(Object.hasOwn(state,'website'),false);
   },9000);
  };
  await toggle({main:false,channels:false});
  await Promise.all([otherMain,port,extra].map(portClosed));
  await toggle({main:true,channels:false});
  assert.equal((await tls(otherMain,'/main/info')).status,200);
  await Promise.all([port,extra].map(portClosed));
  await toggle({main:false,channels:true});
  await portClosed(otherMain);
  assert.equal((await tls(port,'/health')).status,200);
  assert.equal((await tls(extra,'/health')).status,200);
  await toggle({main:true,channels:true});
  if(index===0)await page.screenshot({path:path.join(scratchBase,'windows-terminal-running.png'),animations:'disabled'});
  assert.deepEqual(pageErrors,[]);
  await browser.close();
  browser=null;
  assert.equal((await tls(port,'/health')).status,200);
  assert.equal((await tls(extra,'/health')).status,200);
  assert.ok((await rpc(service,'serverInvite',room.id,'public')).inviteCode);

  const a=await connectPeer(port,room,connections),b=await connectPeer(port,room,connections),third=await connectPeer(extra,extraRoom,connections);
  let stray=0;third.ws.on('message',(data,binary)=>{if(binary)stray++;});
  const payloadA=Buffer.alloc(12*MiB,31),payloadB=Buffer.alloc(12*MiB,67);
  const started=performance.now();
  const bulk=Promise.all([upload(port,room.id,a.cookie,'payload-a.bin',payloadA),upload(port,room.id,b.cookie,'payload-b.bin',payloadB)]);
  const health=async()=>{
   const times=[];
   for(let i=0;i<80;i++){
    const start=performance.now();
    assert.equal((await tls(otherMain,'/health')).status,200);
    times.push(performance.now()-start);
    await delay(10);
   }
   return Math.round(times.sort((a,b)=>a-b)[75]*10)/10;
  };
  const checked=await Promise.all([
   bulk.then(files=>({files,ms:performance.now()-started})),
   rpc(service,'serverChannelDiagnose',{id:room.id}),health(),friendTraffic(otherMain),
   (async()=>{for(const stream of ['mic','music','screen'])await relay(a,b,stream);})()
  ]);
  const local=checked[1].checks[0].voice;
  for(const transport of ['udp','tcp']){
   assert.equal(local[transport].reachable,true);
   assert.equal(local[transport].received,local[transport].sent);
  }
  assert.equal(stray,0);
  for(const [i,item] of checked[0].files.entries()){
   const reply=await tls(port,'/api/files/'+item.id,{cookie:a.cookie});
   assert.equal(reply.status,200);
   const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
   assert.equal(sha(reply.body),sha(i?payloadB:payloadA));
  }
  for(const socket of connections)socket.terminate();
  const persisted=await rpc(service,'serverStatus');
  assert.equal((await panel(service,'/panel/api/rpc',{data:{method:'serverLocalPanelConfigure',args:[{port}]}})).status,409);
  const localConfig=await rpc(service,'serverLocalPanelConfigure',{port:fixedLocal});
  assert.equal(localConfig.actualPort,Number(new URL(origin).port));
  assert.equal(localConfig.restartRequired,true);
  await rpc(service,'restart');
  const restartedService={...service,origin:'http://127.0.0.1:'+fixedLocal};
  const restarted=await eventually(async()=>{const value=await rpc(restartedService,'serverStatus');assert.equal(value.channelsRunning,2);assert.equal(value.mainService.running,true);assert.equal(Object.hasOwn(value,'website'),false);return value;},10000);
  assert.equal(restarted.rooms.find(r=>r.id===room.id).port,port);
  await stop(restartedService);
  const oldKey=service.key;
  const again=await start(home,processes);
  assert.equal(again.origin,restartedService.origin);
  assert.notEqual(again.key,oldKey);
  assert.equal((await panel({...again,key:oldKey},'/panel/api/session')).status,401);
  const saved=await rpc(again,'serverStatus');
  assert.equal(saved.activationPending,true);
  assert.equal(saved.mainService.port,persisted.mainService.port);
  assert.equal(saved.rooms.length,2);
  assert.equal(Object.hasOwn(saved,'website'),false);
  await Promise.all([otherMain,port,extra].map(portClosed));
  const remoteLogin=await remoteRequest('/panel/api/login',{data:{password:adminPassword},headers:{Origin:'https://'+remoteHost}});
  assert.equal(remoteLogin.status,200,remoteLogin.body.toString());
  const {token}=JSON.parse(remoteLogin.body);
  assert.equal((await remoteRequest('/panel/api/session',{headers:{Authorization:'Bearer '+token}})).status,200);
  assert.equal((await rpc(again,'serverStart')).channelsRunning,2);
  const exit=once(again.run,'exit',{signal:AbortSignal.timeout(12000)});
  again.run.stdin.write('stop\r\n');
  assert.deepEqual(await exit,[0,null]);
  assert.match(again.log(),/正在停止服务端/);
  await Promise.all([otherMain,port,extra,remotePort].map(portClosed));
  return {zip:path.basename(zip),pass:true,version:before.version,tcp:local.tcp,udp:local.udp,
   uploadMiB:24,uploadSeconds:Math.round(checked[0].ms)/1000,mainHealthP95ms:checked[2],signedFriendRequests:24,
   independentServices:['main','channels','all'],remoteHTTPS:true,fixedLocalPort:true,stopCommand:true};
 }catch(error){
  const stdout=[...processes].map(child=>child.pid).join(',');
  console.error('Windows package test failed',index,stdout);
  throw error;
 }finally {
  for(const socket of connections)socket.terminate();
  if(browser)await browser.close();
  if(blocker)await new Promise(resolve=>blocker.close(resolve));
  for(const child of processes)if(child.pid&&child.exitCode===null&&child.signalCode===null){
   const closed=once(child,'exit',{signal:AbortSignal.timeout(10000)});
   spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});
   await closed.catch(()=>{});
  }
 }
}
async function eventually(check,timeout){
 const until=Date.now()+timeout;
 for(;;){
  try{return await check();}catch(error){if(Date.now()>until)throw error;await delay(150);}
 }
}
try {
 for(const [i,zip] of artifacts.entries()){
  const result=await tryPackage(zip,i);
  results.push(result);
  console.log(JSON.stringify(result));
 }
 await writeFile(path.join(scratchBase,'windows-terminal-test-results.json'),JSON.stringify(results,null,2));
}finally{
 agent.destroy();
 const actual=await realpath(scratch);
 if(path.dirname(actual)!==scratchBase||!path.basename(actual).startsWith('win-terminal-test-'))throw Error('Unsafe test path');
 await rm(actual,{recursive:true,force:true,maxRetries:7,retryDelay:200});
}
