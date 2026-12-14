import type { Hono } from 'hono';
import type { UpgradeWebSocket } from 'hono/ws';
import type { WebSocket } from 'ws';
import type { Services } from '../services.ts';

export function collaboration(
  app: Hono,
  upgradeWebSocket: UpgradeWebSocket<WebSocket>,
  services: Services,
  origin: string,
) {
  return app.get(
    '/collaboration',
    async (c, next) => {
      const from = c.req.header('origin');
      if (from !== undefined && from !== origin) return c.text('Forbidden', 403);
      return next();
    },
    upgradeWebSocket((c) => {
      let connection: ReturnType<typeof services.collaboration.hocuspocus.handleConnection>;
      return {
        onOpen(_event, socket) {
          socket.raw!.binaryType = 'arraybuffer';
          connection = services.collaboration.hocuspocus.handleConnection(socket.raw!, c.req.raw);
        },
        onMessage(event) {
          connection?.handleMessage(new Uint8Array(event.data as ArrayBuffer));
        },
        onClose(event) {
          connection?.handleClose({ code: event.code, reason: event.reason });
        },
      };
    }),
  );
}
