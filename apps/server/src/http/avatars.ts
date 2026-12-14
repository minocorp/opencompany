import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { users } from '@opencompany/db/schema';
import { identify } from '../auth/actor.ts';
import type { Services } from '../services.ts';

const Params = z.object({ userId: z.uuid(), avatarId: z.uuid() });

export function avatars(services: Services) {
  return new Hono().get('/:userId/:avatarId', async (c) => {
    const actor = await identify(c.req.raw.headers, services.db);
    if (!actor) return c.text('Unauthorized', 401);
    const params = Params.safeParse(c.req.param());
    if (!params.success) return c.notFound();

    const [user] = await services.db
      .select({ avatar: users.avatar })
      .from(users)
      .where(eq(users.id, params.data.userId));
    if (user?.avatar?.id !== params.data.avatarId) return c.notFound();

    const response = await services.storage.serve({ ...user.avatar, name: 'avatar' });
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
    return response;
  });
}
