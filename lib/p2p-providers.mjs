export const p2pHTTPPort = 38781;
export const p2pTCPPort = 38782;
export const p2pProviders = {
  cloudflare: { name: 'Cloudflare', transport: 'tunnel' },
  chmlfrp: { name: 'ChmlFrp', transport: 'tcp' },
  sakurafrp: { name: 'SakuraFrp 樱花', transport: 'tcp' },
  custom: { name: '自定义' },
};

export function p2pProvider(value) {
  return typeof value === 'string' && Object.hasOwn(p2pProviders, value) ? value : 'custom';
}

export function p2pEndpoint(line) {
  return line.transport === 'tunnel' && line.port === 443 ? line.address : `${line.address}:${line.port}`;
}
