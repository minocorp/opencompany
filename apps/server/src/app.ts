import { createNodeWebSocket } from '@hono/node-ws';
import { Hono } from 'hono';
import { auth } from './http/auth.ts';
import { googleAuth } from './http/google-auth.ts';
import { mobileAuth } from './http/mobile-auth.ts';
import { collaboration } from './http/collaboration.ts';
import { avatars } from './http/avatars.ts';
import { files } from './http/files.ts';
import { gateway } from './http/gateway.ts';
import { health } from './http/health.ts';
import { hooks } from './http/hooks.ts';
import { livekit } from './http/livekit.ts';
import { rtc } from './http/rtc.ts';
import { mcp } from './http/mcp.ts';
import { oauth } from './http/oauth.ts';
import { openApi, rpc, rpcSocket } from './http/orpc.ts';
import { sameOrigin } from './http/same-origin.ts';
import { web } from './http/web.ts';
import type { Lifecycle } from './lifecycle.ts';
import type { Services } from './services.ts';

export function createApp(
  services: Services,
  lifecycle: Lifecycle,
  origin: string,
  webRoot?: string,
) {
  const root = new Hono();
  const sockets = createNodeWebSocket({ app: root });
  const { media, callKeeper } = services;
  const authorization = oauth(services);
  const withCalls =
    media && callKeeper
      ? rtc(root, sockets.upgradeWebSocket, media, origin).route(
          '/livekit',
          livekit(media, callKeeper, services.logger),
        )
      : root;
  const app = gateway(
    collaboration(
      rpcSocket(withCalls, sockets.upgradeWebSocket, services, origin),
      sockets.upgradeWebSocket,
      services,
      origin,
    ),
    sockets.upgradeWebSocket,
    services,
  )
    .route('/hooks', hooks(services))
    .route('/.well-known', authorization.wellKnown)
    .route('/oauth', authorization.endpoints)
    .use(sameOrigin(origin))
    .route('/health', health(services, lifecycle))
    .route('/auth/google', googleAuth(services))
    .route('/auth/mobile', mobileAuth(services))
    .route('/auth', auth(services))
    .route('/oauth/authorize', authorization.consent)
    .route('/files', files(services))
    .route('/avatars', avatars(services))
    .use('/rpc/*', rpc(services))
    .use('/api/*', openApi(services))
    .all('/mcp', mcp(services));
  return {
    app: webRoot ? app.route('/', web(webRoot)) : app,
    injectWebSocket: (server: Parameters<typeof sockets.injectWebSocket>[0]) =>
      sockets.injectWebSocket(server),
  };
}
