import type { Hono } from 'hono';
import type { UpgradeWebSocket } from 'hono/ws';
import { WebSocket } from 'ws';
import type { Media } from '../modules/calls/media.ts';

export function rtc(
  app: Hono,
  upgradeWebSocket: UpgradeWebSocket<WebSocket>,
  media: Media,
  origin: string,
) {
  const upstream = (path: string, protocol: 'http' | 'ws') => {
    const target = new URL(path, media.url);
    const secure = target.protocol === 'https:' || target.protocol === 'wss:';
    target.protocol = secure ? `${protocol}s:` : `${protocol}:`;
    return target;
  };
  const credentials = (authorization: string | undefined): Record<string, string> =>
    authorization ? { authorization } : {};

  return app.on(
    'GET',
    ['/rtc', '/rtc/*'],
    async (c, next) => {
      const from = c.req.header('origin');
      if (from !== undefined && from !== origin) return c.text('Forbidden', 403);
      if (c.req.header('upgrade')?.toLowerCase() === 'websocket') return next();
      const url = new URL(c.req.url);
      const response = await fetch(upstream(url.pathname + url.search, 'http'), {
        headers: credentials(c.req.header('authorization')),
      });
      return c.newResponse(response.body, response);
    },
    upgradeWebSocket((c) => {
      const url = new URL(c.req.url);
      const headers = credentials(c.req.header('authorization'));
      let server: WebSocket | undefined;
      const pending: (Buffer | ArrayBuffer | string)[] = [];
      return {
        onOpen(_event, client) {
          client.raw!.binaryType = 'arraybuffer';
          server = new WebSocket(upstream(url.pathname + url.search, 'ws'), { headers });
          server.binaryType = 'arraybuffer';
          server.on('open', () => {
            for (const data of pending.splice(0)) server!.send(data);
          });
          server.on('message', (data, binary) =>
            client.send(binary ? (data as ArrayBuffer) : (data as Buffer).toString()),
          );
          server.on('close', (code, reason) => client.close(closeCode(code), reason.toString()));
          server.on('error', () => client.close(1011, 'Media server unavailable'));
        },
        onMessage(event) {
          const data = event.data as ArrayBuffer | string;
          if (server?.readyState === WebSocket.OPEN) server.send(data);
          else pending.push(data);
        },
        onClose() {
          server?.close();
        },
      };
    }),
  );
}

const closeCode = (code: number) => (code === 1005 || code === 1006 ? 1000 : code);
