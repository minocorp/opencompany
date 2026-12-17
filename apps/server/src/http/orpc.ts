import type { Hono, MiddlewareHandler } from 'hono';
import type { UpgradeWebSocket } from 'hono/ws';
import type { WebSocket } from 'ws';
import { RPCHandler } from '@orpc/server/fetch';
import { RPCHandler as SocketHandler } from '@orpc/server/websocket';
import { OpenAPIGenerator } from '@orpc/openapi';
import { OpenAPIHandler } from '@orpc/openapi/fetch';
import { OpenAPIReferenceHandlerPlugin } from '@orpc/openapi/plugins';
import {
  RequestHeadersPlugin,
  RequestLimitHandlerPlugin,
  ResponseHeadersPlugin,
} from '@orpc/server/plugins';
import { identify } from '../auth/actor.ts';
import { sessionCookie } from '../auth/cookie.ts';
import { converter } from '../orpc/json-schema.ts';
import { router } from '../orpc/router.ts';
import type { Context } from '../orpc/base.ts';
import type { Services } from '../services.ts';

type Handler = Pick<RPCHandler<Context>, 'handle'>;

const formOverhead = 1024 * 1024;

/** The largest JSON input is a page of 500,000 characters; this leaves room for escaping. */
const jsonLimit = 4 * 1024 * 1024;

/** Only these take files, so only they get the upload limit. */
const uploads = {
  users: { setAvatar: router.users.setAvatar },
  workspaces: { setLogo: router.workspaces.setLogo },
  bots: { setAvatar: router.bots.setAvatar },
  webhooks: { setAvatar: router.webhooks.setAvatar },
  files: { upload: router.files.upload },
};

export function rpc(services: Services) {
  return mount(
    [
      new RPCHandler(uploads, { plugins: plugins(uploadLimit(services)) }),
      new RPCHandler(router, { plugins: plugins(jsonLimit) }),
    ],
    '/rpc',
    services,
  );
}

export function openApi(services: Services) {
  const spec = () =>
    new OpenAPIGenerator({ converters: [converter] }).generate(router, {
      base: { info: { title: 'opencompany', version: '0.0.0' } },
    });
  const handler = new OpenAPIHandler(router, {
    plugins: [
      ...plugins(jsonLimit),
      new OpenAPIReferenceHandlerPlugin({ spec, docsTitle: 'opencompany API' }),
    ],
  });
  return mount(
    [new OpenAPIHandler(uploads, { plugins: plugins(uploadLimit(services)) }), handler],
    '/api',
    services,
  );
}

function uploadLimit(services: Services) {
  return services.maxUploadBytes + formOverhead;
}

function plugins(maxBodySize: number) {
  return [
    new RequestLimitHandlerPlugin<Context>({ maxBodySize }),
    new RequestHeadersPlugin<Context>(),
    new ResponseHeadersPlugin<Context>(),
  ];
}

function mount(handlers: Handler[], prefix: `/${string}`, services: Services): MiddlewareHandler {
  return async (c, next) => {
    const actor = await identify(c.req.raw.headers, services.db, (token, expiresAt) =>
      c.header('Set-Cookie', sessionCookie.set(token, expiresAt, services.secureCookies), {
        append: true,
      }),
    );
    for (const handler of handlers) {
      const { matched, response } = await handler.handle(c.req.raw, {
        prefix,
        context: { ...services, actor },
      });
      if (matched) return c.newResponse(response.body, response);
    }
    return next();
  };
}

const heartbeatInterval = 30_000;

/**
 * The browser's long-lived streams on one WebSocket per tab. Over HTTP/1.1 each stream held one
 * of the six connections a browser opens to a host, so six tabs left none for loading a page.
 * Each call identifies with the handshake's cookie, as `/rpc` does per request.
 */
export function rpcSocket(
  app: Hono,
  upgradeWebSocket: UpgradeWebSocket<WebSocket>,
  services: Services,
  origin: string,
) {
  const handler = new SocketHandler({
    events: { subscribe: router.events.subscribe },
    notifications: { stream: router.notifications.stream },
  });
  return app.get(
    '/rpc/socket',
    async (c, next) => {
      if (c.req.header('origin') !== origin) return c.text('Forbidden', 403);
      return next();
    },
    upgradeWebSocket((c) => {
      const context = async () => ({
        ...services,
        actor: await identify(c.req.raw.headers, services.db),
      });
      let heartbeat: NodeJS.Timeout | undefined;
      return {
        onOpen(_event, socket) {
          const raw = socket.raw!;
          let alive = true;
          raw.on('pong', () => (alive = true));
          heartbeat = setInterval(() => {
            if (!alive) return raw.terminate();
            alive = false;
            raw.ping();
          }, heartbeatInterval);
        },
        onMessage(event, socket) {
          handler
            .message(socket.raw!, event.data as string | ArrayBuffer, { context })
            .catch((err: unknown) => services.logger.error({ err }, 'rpc socket message failed'));
        },
        onClose(_event, socket) {
          clearInterval(heartbeat);
          void handler.close(socket.raw!);
        },
      };
    }),
  );
}
