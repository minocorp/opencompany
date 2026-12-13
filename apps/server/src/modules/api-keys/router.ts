import { and, desc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { apiKeys as table } from '@opencompany/db/schema';
import { createApiKey } from '../../auth/api-keys.ts';
import { authed } from '../../orpc/base.ts';

const ApiKey = z.object({
  id: z.uuid(),
  name: z.string(),
  preview: z.string(),
  lastUsedAt: z.date().nullable(),
  createdAt: z.date(),
});

export const apiKeys = {
  create: authed
    .meta(openapi({ method: 'POST', path: '/api-keys', summary: 'Create an API key' }))
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .output(ApiKey.omit({ lastUsedAt: true }).extend({ token: z.string() }))
    .handler(({ input, context }) => createApiKey(context.db, context.actor.id, input.name)),

  list: authed
    .meta(openapi({ method: 'GET', path: '/api-keys', summary: 'List your API keys' }))
    .output(z.array(ApiKey))
    .handler(({ context }) =>
      context.db
        .select({
          id: table.id,
          name: table.name,
          preview: table.preview,
          lastUsedAt: table.lastUsedAt,
          createdAt: table.createdAt,
        })
        .from(table)
        .where(eq(table.userId, context.actor.id))
        .orderBy(desc(table.createdAt)),
    ),

  revoke: authed
    .meta(openapi({ method: 'DELETE', path: '/api-keys/{id}', summary: 'Revoke an API key' }))
    .input(z.object({ id: z.uuid() }))
    .handler(async ({ input, context }) => {
      const deleted = await context.db
        .delete(table)
        .where(and(eq(table.id, input.id), eq(table.userId, context.actor.id)))
        .returning({ id: table.id });
      if (deleted.length === 0) throw new ORPCError('NOT_FOUND');
    }),
};
