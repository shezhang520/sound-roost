import { existsSync, readFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import path from 'node:path';
import { atomicJSON } from './storage-location.mjs';
import { quickTunnelHost } from './tunnel-transport.mjs';
import { p2pHTTPPort, p2pProvider, p2pProviders } from '../lib/p2p-providers.mjs';

const maxEntries = 12;
const hostname = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)*$/i;
const validPort = port => Number.isInteger(port) && port >= 1 && port <= 65535;

export function normalizeP2PLine(value) {
  const id = String(value?.id || '');
  const name = String(value?.name || '').trim();
  const provider = p2pProvider(value?.provider);
  const transport = p2pProviders[provider].transport || value?.transport || 'tcp';
  if (!['tcp','tunnel'].includes(transport)) throw Error('请选择有效的线路协议');
  if (!/^[a-z\d-]{1,48}$/i.test(id) || name.length > 40) throw Error('请填写有效的线路名称');
  const publicAddress = String(value?.endpoint ?? value?.address ?? '').trim().toLowerCase();
  const match = /^(?:(https|wss|tcp):\/\/)?([a-z\d.-]{1,254})(?::(\d{1,5}))?(\/)?$/.exec(publicAddress);
  const [, scheme, host, explicitPort, slash] = match || [];
  const address = host?.replace(/\.$/, '');
  const port = Number(explicitPort || (scheme === 'https' || scheme === 'wss' ? 443 : value?.port ?? (transport === 'tunnel' ? 443 : 0)));
  if (!address || !hostname.test(address) || (/^[\d.]+$/.test(address) && !isIPv4(address)) || !validPort(port)
      || (scheme && (transport === 'tunnel' ? scheme === 'tcp' : scheme !== 'tcp')) || (slash && transport === 'tcp')) {
    throw Error(transport === 'tunnel' ? '请输入 HTTPS 域名，可附带端口' : '请粘贴服务商提供的公网连接地址，包含远程端口');
  }
  if (address === 'trycloudflare.com' || quickTunnelHost(address) && (transport !== 'tunnel' || port !== 443 || value?.testOnly !== true)) {
    throw Error('Cloudflare 临时网址仅用于启用测试模式的 WebSocket 线路，端口为 443');
  }
  if (transport === 'tunnel') {
    if (!address.includes('.') || isIPv4(address)) throw Error('WebSocket 线路需要有可信 HTTPS 证书的域名');
    if (provider === 'cloudflare' && port !== 443) throw Error('Cloudflare 公网入口使用 443 端口');
    return { id, name, provider, address, port, transport, ...(quickTunnelHost(address)?{testOnly:true}:{}) };
  }
  const origin = provider === 'custom' && (!value.provider || value.origin === 'host') ? 'host' : 'relay';
  return { id, name, provider, address, port, transport, origin };
}

function normalize(value) {
  if (!Array.isArray(value?.entries) || value.entries.length > maxEntries) throw Error('最多可以保存 12 条 P2P 线路');
  const entries = value.entries.map(normalizeP2PLine);
  if (new Set(entries.map(line => line.id)).size !== entries.length ||
      new Set(entries.map(line => (line.transport || 'tcp') + '|' + line.address + ':' + line.port)).size !== entries.length) {
    throw Error('这条 P2P 线路已存在');
  }
  const activeId = value.activeId || entries[0]?.id || '';
  if (activeId && !entries.some(line => line.id === activeId)) throw Error('请选择有效的默认线路');
  const bridgePort = Number(value.bridgePort ?? p2pHTTPPort);
  if (!validPort(bridgePort)) throw Error('本机 WebSocket 端口应在 1–65535 之间');
  return { activeId, entries, ...(entries.some(line => line.transport === 'tunnel') ? {bridgePort} : {}) };
}

export class P2PEntry {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'p2p-entry.json');
    this.value = { activeId: '', entries: [] };
    if (!existsSync(this.file)) return;
    try {
      const previous = JSON.parse(readFileSync(this.file, 'utf8'));
      if (Array.isArray(previous.entries)) this.value = normalize(previous);
      else if (previous.address && previous.provider !== 'cloudflare') {
        this.value = normalize({ entries: [{ ...previous, provider: 'custom', origin: 'host', id: 'legacy', port: previous.port || 3781 }] });
      }
    } catch {}
  }

  configure(data) {
    const value = this.validate(data);
    atomicJSON(this.file, value);
    this.value = value;
    return value;
  }

  validate(data) { return normalize(data); }

  line(id = this.value.activeId) {
    return this.value.entries.find(item => item.id === id);
  }

  entry(id = this.value.activeId) {
    const line = this.line(id);
    return line ? { address: line.address, port: line.port, ...(line.transport === 'tunnel' ? {transport:line.transport} : {}) } : null;
  }
}
