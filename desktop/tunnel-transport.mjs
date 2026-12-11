import http from 'node:http';
import { Duplex } from 'node:stream';
import { createWebSocketStream, WebSocket, WebSocketServer } from 'ws';

const route = '/tongpin-connect';
const options = {perMessageDeflate:false,maxPayload:2*1024*1024};

export function tunnelSocket(target, callback) {
  const ws = new WebSocket(`wss://${target.address}:${target.port}${route}`, {
    ...options, handshakeTimeout:6500, ...(target.tunnelCA?{ca:target.tunnelCA}:{}),
  });
  let settled = false;
  const finish = (error, stream) => {
    if (settled) return;
    settled = true;
    callback(error, stream);
  };
  ws.on('error', finish);
  ws.once('close', () => finish(Error('WebSocket 线路已断开')));
  ws.once('open', () => {
    const stream = createWebSocketStream(ws, {highWaterMark:64*1024});
    stream.on('error', () => {});
    finish(null, stream);
  });
  return ws;
}

export function quickTunnelHost(host) {
  return host === 'trycloudflare.com' || host.endsWith('.trycloudflare.com');
}

export async function openTunnelBridge(port, onConnection) {
  const wss = new WebSocketServer({...options,noServer:true});
  const server = http.createServer((_request, response) => {
    response.writeHead(404, {'Cache-Control':'no-store'}).end();
  });
  server.headersTimeout = 10000;
  server.on('upgrade', (request, socket, head) => {
    if (request.url !== route || request.headers.origin || wss.clients.size >= 80) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, ws => {
      const wire = createWebSocketStream(ws, {highWaterMark:64*1024});
      const stream = new Duplex({
        read() { wire.resume(); },
        write(chunk, _encoding, callback) { wire.write(chunk, callback); },
        final(callback) { wire.end(callback); },
        destroy(error, callback) { ws.terminate(); callback(error); },
      });
      stream.setTimeout = socket.setTimeout.bind(socket);
      stream.setNoDelay = socket.setNoDelay.bind(socket);
      stream.setKeepAlive = socket.setKeepAlive.bind(socket);
      wire.on('data', chunk => { if (!stream.push(chunk)) wire.pause(); });
      wire.on('error', error => stream.destroy(error));
      wire.on('end', () => stream.push(null));
      wire.on('close', () => stream.destroy());
      stream.on('error', () => {});
      onConnection(stream);
    });
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    wss.close();
    throw error;
  }
  return {
    port: server.address().port,
    async close() {
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}
