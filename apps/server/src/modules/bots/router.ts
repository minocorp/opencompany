import { asc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { bots as table, members, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import {
  ApiKey,
  CreatedApiKey,
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from '../../auth/api-keys.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireManager, requireMember } from '../workspaces/access.ts';

const Bot = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  description: z.string(),
  createdBy: z.uuid().nullable(),
  createdAt: z.date(),
});

const BotId = z.object({ botId: z.uuid() });

export const bots = {
  create: authenticated
    .meta(
      openapi({ method: 'POST', path: '/workspaces/{workspaceId}/bots', summary: 'Create a bot' }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(500).default(''),
      }),
    )
    .output(Bot)
    .handler(async ({ input: { workspaceId, name, description }, context }) => {
      await requireManager(context.db, workspaceId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [user] = await tx
          .insert(users)
          .values({ kind: 'bot', name })
          .returning({ id: users.id });
        const [bot] = await tx
          .insert(table)
          .values({ userId: user!.id, workspaceId, description, createdBy: context.actor.id })
          .returning();
        await tx.insert(members).values({ workspaceId, userId: user!.id, role: 'member' });
        emit(workspaceId, { type: 'bot.created', data: { botId: user!.id, name } });
        return {
          id: bot!.userId,
          workspaceId,
          name,
          description,
          createdBy: bot!.createdBy,
          createdAt: bot!.createdAt,
        };
      });
    }),

  list: authenticated
    .meta(openapi({ method: 'GET', path: '/workspaces/{workspaceId}/bots', summary: 'List bots' }))
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Bot))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select({
          id: table.userId,
          workspaceId: table.workspaceId,
          name: users.name,
          description: table.description,
          createdBy: table.createdBy,
          createdAt: table.createdAt,
        })
        .from(table)
        .innerJoin(users, eq(users.id, table.userId))
        .where(eq(table.workspaceId, input.workspaceId))
        .orderBy(asc(users.name));
    }),

  delete: authenticated
    .meta(openapi({ method: 'DELETE', path: '/bots/{botId}', summary: 'Delete a bot' }))
    .input(BotId)
    .handler(async ({ input, context }) => {
      const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.delete(users).where(eq(users.id, input.botId));
        emit(workspaceId, { type: 'bot.deleted', data: { botId: input.botId } });
      });
    }),

  keys: {
    create: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/bots/{botId}/keys',
          summary: 'Create an API key for a bot',
        }),
      )
      .input(BotId.extend({ name: z.string().trim().min(1).max(100) }))
      .output(CreatedApiKey)
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        return createApiKey(context.db, input.botId, input.name);
      }),

    list: authenticated
      .meta(
        openapi({ method: 'GET', path: '/bots/{botId}/keys', summary: "List a bot's API keys" }),
      )
      .input(BotId)
      .output(z.array(ApiKey))
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        return listApiKeys(context.db, input.botId);
      }),

    revoke: authenticated
      .meta(
        openapi({
          method: 'DELETE',
          path: '/bots/{botId}/keys/{keyId}',
          summary: "Revoke a bot's API key",
        }),
      )
      .input(BotId.extend({ keyId: z.uuid() }))
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        if (!(await revokeApiKey(context.db, input.botId, input.keyId)))
          throw new ORPCError('NOT_FOUND');
      }),
  },
};

async function requireManagedBot(db: Database, botId: string, userId: string) {
  const [bot] = await db
    .select({ workspaceId: table.workspaceId })
    .from(table)
    .where(eq(table.userId, botId));
  if (!bot) throw new ORPCError('NOT_FOUND');
  await requireManager(db, bot.workspaceId, userId);
  return bot.workspaceId;
}
