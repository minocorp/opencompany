import { Hono } from 'hono';
import { auth } from './http/auth.ts';
import { health } from './http/health.ts';
import { mcp } from './http/mcp.ts';
import { openApi, rpc } from './http/orpc.ts';
import { sameOrigin } from './http/same-origin.ts';
import type { Lifecycle } from './lifecycle.ts';
import type { Services } from './services.ts';

export function createApp(services: Services, lifecycle: Lifecycle, origin: string) {
  return new Hono()
    .use(sameOrigin(origin))
    .route('/health', health(services, lifecycle))
    .route('/auth', auth(services))
    .use('/rpc/*', rpc(services))
    .use('/api/*', openApi(services))
    .all('/mcp', mcp(services));
}
