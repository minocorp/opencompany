import { Hono } from 'hono';
import { sql } from 'drizzle-orm';
import type { Lifecycle } from '../lifecycle.ts';
import type { Services } from '../services.ts';

export function health(services: Services, lifecycle: Lifecycle) {
  return new Hono()
    .get('/', (c) => c.json({ status: 'ok' }))
    .get('/ready', async (c) => {
      if (!lifecycle.ready) return c.json({ status: 'draining' }, 503);
      try {
        await services.db.execute(sql`select 1`);
        return c.json({ status: 'ready' });
      } catch (error) {
        services.logger.warn({ err: error }, 'readiness check failed');
        return c.json({ status: 'unavailable' }, 503);
      }
    });
}
