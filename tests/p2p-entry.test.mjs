import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { P2PEntry } from '../desktop/p2p-entry.mjs';
import { DesktopService, makeInviteCode, parseInvite, pinnedAgent } from '../desktop/service.mjs';
import selfsigned from '../desktop/node_modules/selfsigned/index.js';

const routes = [
  { id: 'main', name: '国内', address: 'example.cn', port: 4531 },
  { id: 'backup', name: '海外', address: 'example.org', port: 5328 },
];

function withProfile(run) {
  return async () => {
    const root = realpathSync(fileURLToPath(new URL('.', import.meta.url)));
    const directory = mkdtempSync(path.join(root, 'sound-roost-p2p-'));
    try {
      await run(directory);
    } finally {
      const actual = realpathSync(directory);
      if (path.dirname(actual) === root && path.basename(actual).startsWith('sound-roost-p2p-')) {
        rmSync(actual, { recursive: true, force: true });
      }
    }
  };
}

test('a saved single entry migrates and the default survives a restart', withProfile(directory => {
  writeFileSync(path.join(directory, 'p2p-entry.json'), JSON.stringify({ address: 'example.cn', port: 4531 }));
  const settings = new P2PEntry(directory);
  assert.deepEqual(settings.entry(), { address: 'example.cn', port: 4531 });
  settings.configure({ entries: routes, activeId: 'backup' });
  const restored = new P2PEntry(directory);
  assert.equal(restored.value.activeId, 'backup');
  assert.deepEqual(restored.entry('main'), { address: 'example.cn', port: 4531 });
  assert.deepEqual(restored.entry(), { address: 'example.org', port: 5328 });
  assert.throws(() => restored.configure({ entries: [...routes, { ...routes[0], id: 'duplicate' }] }), /已存在/);
  assert.throws(() => restored.configure({ entries: [{ ...routes[0], address: 'sample.trycloudflare.com', port: 443 }] }), /临时网址/);
  assert.equal(new P2PEntry(directory).value.activeId, 'backup');
  restored.configure({ entries: [] });
  assert.equal(new P2PEntry(directory).entry(), null);
}));

test('a selected route changes only the endpoint embedded in this invite', withProfile(async directory => {
  const p2pEntry = new P2PEntry(directory);
  p2pEntry.configure({ entries: routes, activeId: 'main' });
  const fp = 'A'.repeat(64), code = 'B'.repeat(10);
  const service = {
    p2pEntry, fp, port: 3781,
    db: { prepare: () => ({ get: () => ({ status: 'active', network_mode: 'p2p' }) }) },
    roomPorts: { config: () => undefined },
    startHost: async () => {},
    p2pLineForRoom: (_room, id) => p2pEntry.line(id),
    prepareP2PLine: async () => {},
    localAddresses: () => ['192.168.10.20'],
    info: () => ({}),
  };
  const invite = (...args) => DesktopService.prototype.getInvite.call(service, code, ...args);
  assert.deepEqual(parseInvite((await invite()).inviteCode), { address: 'example.cn', port: 4531, fp, code });
  assert.deepEqual(parseInvite((await invite('public', undefined, false, 'backup')).inviteCode), { address: 'example.org', port: 5328, fp, code });
  assert.deepEqual(parseInvite((await invite('lan')).inviteCode), { address: '192.168.10.20', port: 3781, fp, code });
  assert.equal(p2pEntry.value.activeId, 'main');
  await assert.rejects(invite('public', undefined, false, 'removed'), /重新选择/);
}));

test('named WSS and explicitly opted-in temporary routes use distinct settings', withProfile(directory => {
  const settings = new P2PEntry(directory);
  const named = {id:'name',name:'Named',address:'relay.example.net',port:443,transport:'tunnel'};
  const quick = {...named,id:'test',address:'sample.trycloudflare.com'};
  assert.throws(() => settings.configure({entries:[quick]}), /测试模式/);
  settings.configure({entries:[named,{...quick,testOnly:true}],activeId:'name',bridgePort:40443});
  const restored = new P2PEntry(directory);
  assert.equal(restored.value.bridgePort,40443);
  for (const id of ['name','test']) {
    const entry = {...restored.entry(id),fp:'A'.repeat(64),code:'B'.repeat(32)};
    assert.deepEqual(parseInvite(makeInviteCode(entry)),entry);
  }
}));

test('WSS uses outer certificate verification and the inner host fingerprint', withProfile(async directory => {
  const dataDir=path.join(directory,'profile');
  mkdirSync(dataDir);
  cpSync(fileURLToPath(new URL('../drizzle/',import.meta.url)),path.join(directory,'drizzle'),{recursive:true});
  const service=new DesktopService({root:directory,dataDir,port:0,listenHost:'127.0.0.1',vault:{read:()=>null}});
  const cert=await selfsigned.generate([{name:'commonName',value:'127.0.0.1'}],{
    extensions:[{name:'subjectAltName',altNames:[{type:7,ip:'127.0.0.1'}]}],keySize:2048,
  });
  const proxy=https.createServer({key:cert.private,cert:cert.cert});
  const sockets=new Set();
  try {
    await service.startHost();
    const bridge=await service.startP2PBridge(0);
    proxy.on('upgrade',(request,socket,head)=>{
      const origin=net.connect(bridge.port,'127.0.0.1');
      sockets.add(socket);sockets.add(origin);
      origin.on('error',()=>socket.destroy());
      socket.on('error',()=>origin.destroy());
      socket.on('close',()=>{sockets.delete(socket);origin.destroy()});
      origin.on('close',()=>{sockets.delete(origin);socket.destroy()});
      const headers=request.rawHeaders.reduce((out,value,index)=>(index%2?out+value+'\r\n':out+value+': '),'');
      origin.write('GET '+request.url+' HTTP/1.1\r\n'+headers+'\r\n');
      if(head.length)origin.write(head);
      origin.pipe(socket).pipe(origin);
    });
    await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
    const entry={address:'127.0.0.1',port:proxy.address().port,transport:'tunnel'};
    const request=async (target,fp) => {
      const agent=pinnedAgent(fp,target);
      try {
        const result=await service.remoteRequest({...target,agent},'/health',{timeout:5000});
        return JSON.parse(result.body);
      } finally { agent.destroy(); }
    };
    await assert.rejects(request(entry,service.fp));
    await assert.rejects(request({...entry,tunnelCA:cert.cert},'A'.repeat(64)),/身份校验失败/);
    assert.equal((await request({...entry,tunnelCA:cert.cert},service.fp)).protocol,'tongpin-host-v2');
  } finally {
    for(const socket of sockets)socket.destroy();
    await new Promise(resolve=>proxy.close(resolve));
    await service.close();
  }
}));
