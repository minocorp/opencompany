import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { WebSocket, WebSocketServer } from 'ws';
import { createHarness, origin, type Harness } from './testing/harness.ts';

describe('rtc proxy', () => {
  let t: Harness;
  let base: string;
  let upstream: Server;
  const sockets: WebSocket[] = [];

  const handshake = (headers: Record<string, string>) =>
    new Promise<{ status: number; echo?: string }>((resolve) => {
      const socket = new WebSocket(`${base.replace('http:', 'ws:')}/rtc/v1?access_token=t`, {
        headers,
      });
      sockets.push(socket);
      socket.on('open', () => socket.send('ping'));
      socket.on('message', (data: Buffer) => resolve({ status: 101, echo: data.toString() }));
      socket.on('unexpected-response', (_request, response) =>
        resolve({ status: response.statusCode ?? 0 }),
      );
    });

  beforeAll(async () => {
    upstream = createServer((request, response) =>
      response.end(`${request.headers.authorization} ${request.url}`),
    );
    const echo = new WebSocketServer({ server: upstream });
    echo.on('connection', (socket, request) =>
      socket.on('message', (data: Buffer) =>
        socket.send(`${request.headers.authorization} ${request.url} ${data.toString()}`),
      ),
    );
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    t = await createHarness();
    t.media.media.url = `ws://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    base = await t.listen();
  });

  afterAll(async () => {
    for (const socket of sockets) if (socket.readyState === WebSocket.OPEN) socket.terminate();
    await t.lifecycle.shutdown();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
  });

  it('relays signaling for the web app and native clients', async () => {
    expect(await handshake({ origin })).toEqual({
      status: 101,
      echo: 'undefined /rtc/v1?access_token=t ping',
    });
    expect(await handshake({ authorization: 'Bearer t' })).toEqual({
      status: 101,
      echo: 'Bearer t /rtc/v1?access_token=t ping',
    });
  });

  it('refuses other origins', async () => {
    expect(await handshake({ origin: 'https://evil.example' })).toEqual({ status: 403 });
    const response = await fetch(`${base}/rtc/v1/validate`, {
      headers: { origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
  });

  it('forwards validation requests', async () => {
    const response = await fetch(`${base}/rtc/v1/validate`, {
      headers: { authorization: 'Bearer t' },
    });
    expect(await response.text()).toBe('Bearer t /rtc/v1/validate');
  });
});
