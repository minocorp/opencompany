import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { members, users, webhooks, workspaces, type StoredImage } from '@opencompany/db/schema';
import { identify } from '../auth/actor.ts';
import type { Services } from '../services.ts';

const Params = z.object({ ownerId: z.uuid(), avatarId: z.uuid() });

export function avatars(services: Services) {
  async function serve(
    c: Context,
    find: (ownerId: string, viewerId: string) => Promise<StoredImage | null>,
  ) {
    const actor = await identify(c.req.raw.headers, services.db);
    if (!actor) return c.text('Unauthorized', 401);
    const params = Params.safeParse(c.req.param());
    if (!params.success) return c.notFound();

    const avatar = await find(params.data.ownerId, actor.id);
    if (avatar?.id !== params.data.avatarId) return c.notFound();

    const response = await services.storage.serve({ ...avatar, name: 'avatar' });
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
    return response;
  }

  return new Hono()
    .get('/workspaces/:ownerId/:avatarId', (c) =>
      serve(c, async (workspaceId, viewerId) => {
        const [workspace] = await services.db
          .select({ logo: workspaces.logo })
          .from(workspaces)
          .innerJoin(
            members,
            and(eq(members.workspaceId, workspaces.id), eq(members.userId, viewerId)),
          )
          .where(eq(workspaces.id, workspaceId));
        return workspace?.logo ?? null;
      }),
    )
    .get('/webhooks/:ownerId/:avatarId', (c) =>
      serve(c, async (webhookId) => {
        const [webhook] = await services.db
          .select({ avatar: webhooks.avatar })
          .from(webhooks)
          .where(eq(webhooks.id, webhookId));
        return webhook?.avatar ?? null;
      }),
    )
    .get('/:ownerId/:avatarId', (c) =>
      serve(c, async (userId) => {
        const [user] = await services.db
          .select({ avatar: users.avatar })
          .from(users)
          .where(eq(users.id, userId));
        return user?.avatar ?? null;
      }),
    );
}
