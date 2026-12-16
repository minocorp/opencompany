import type { Hono } from 'hono';
import type { UpgradeWebSocket } from 'hono/ws';
import type { WebSocket } from 'ws';
import { closeCodes, protocolVersion } from '@opencompany/protocol/gateway';
import { identify } from '../auth/actor.ts';
import type { Services } from '../services.ts';

const heartbeatInterval = 30_000;

const bearerProtocol = 'bearer.';

function credentialsOf(headers: Headers) {
  if (headers.has('authorization')) return headers;
  const offered = (headers.get('sec-websocket-protocol') ?? '')
    .split(',')
    .map((value) => value.trim());
  const token = offered
    .find((value) => value.startsWith(bearerProtocol))
    ?.slice(bearerProtocol.length);
  return new Headers(token ? { authorization: `Bearer ${token}` } : {});
}

export function gateway(
  app: Hono,
  upgradeWebSocket: UpgradeWebSocket<WebSocket>,
  services: Services,
) {
  return app.get('/gateway', async (c) => {
    const actor = await identify(credentialsOf(c.req.raw.headers), services.db);
    const grant = actor?.grant;
    if (!actor || !grant || actor.kind !== 'bot' || grant.botId !== actor.id)
      return c.text('Connect with a bot API key', 401);
    const version = Number(c.req.query('v') ?? protocolVersion);
    const bot = { id: actor.id, name: actor.name, workspaceId: grant.workspaceId };
    let session: Awaited<ReturnType<typeof services.bots.open>> = null;
    let opening: Promise<unknown> = Promise.resolve();
    let pending: Promise<unknown> = Promise.resolve();
    let alive = true;
    let heartbeat: NodeJS.Timeout | undefined;
    return upgradeWebSocket(c, {
      onOpen(_event, socket) {
        if (version !== protocolVersion) {
          socket.close(closeCodes.unsupportedVersion, `Use protocol version ${protocolVersion}`);
          return;
        }
        const raw = socket.raw!;
        raw.on('pong', () => (alive = true));
        heartbeat = setInterval(() => {
          if (!alive) return socket.close(closeCodes.heartbeat, 'No heartbeat');
          alive = false;
          raw.ping();
        }, heartbeatInterval);
        opening = services.bots
          .open(
            bot,
            {
              send: (text) => socket.send(text),
              close: (code, reason) => socket.close(code, reason),
            },
            grant.keyId,
          )
          .then(
            (opened) => {
              session = opened;
            },
            (error: unknown) => {
              services.logger.error({ err: error, botId: bot.id }, 'bot connection failed to open');
              socket.close(1011, 'Could not open the connection');
            },
          );
      },
      onMessage(event) {
        const text = typeof event.data === 'string' ? event.data : '';
        pending = Promise.all([opening, pending]).then(() => session?.message(text));
      },
      onClose() {
        clearInterval(heartbeat);
        void Promise.all([opening, pending]).then(() => session?.close());
      },
    });
  });
}
