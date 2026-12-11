import assert from 'node:assert/strict';
const origin=process.env.TEST_URL||'http://127.0.0.1:8787';
let checks=0;
async function call(route,body,cookie='',status=200){const res=await fetch(origin+'/api/'+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));checks++;return {...data,cookie:res.headers.get('set-cookie')?.split(';')[0]}}
const nonce=crypto.randomUUID(),a=await call('auth/register',{name:'HTTP测试甲',email:'a'+nonce+'@example.test',password:nonce}),b=await call('auth/register',{name:'HTTP测试乙',email:'b'+nonce+'@example.test',password:nonce});
const {room}=await call('rooms',{name:'HTTP测试房间'},a.cookie);await call('rooms/join',{code:room.code},b.cookie);
const peerA=crypto.randomUUID(),peerB=crypto.randomUUID();await call('room/enter',{room:room.id,peer:peerA},a.cookie);await call('room/enter',{room:room.id,peer:peerB},b.cookie);
await call('room/message',{room:room.id,peer:peerA,text:'网络接口验证'},a.cookie);
const state=await call('room/state?'+new URLSearchParams({room:room.id,peer:peerB,cursor:'0'}),undefined,b.cookie);assert.equal(state.peers.length,2);assert.equal(state.events.find(e=>e.type==='message').data.text,'网络接口验证');
await call('room/watch',{room:room.id,peer:peerA,url:'https://example.test/test.mp4',seconds:10,playing:false},a.cookie);
assert.equal((await call('room/state?'+new URLSearchParams({room:room.id,peer:peerB}),undefined,b.cookie)).watch.seconds,10);
await call('auth/logout',{},a.cookie);await call('rooms',undefined,a.cookie,401);
const response=await fetch(origin);assert.equal(response.status,200);assert.match(await response.text(),/声栖/);
console.log('PASS: standalone HTTP checks ('+checks+' API calls + production page).');

