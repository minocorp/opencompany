import { and, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { z } from 'zod';
import { botBlocks } from '@opencompany/db/schema';
import { human } from '../../orpc/base.ts';
import { requireVisibleBot } from './access.ts';
import { BotId } from './model.ts';

export const blocks = {
  block: human
    .meta(
      openapi({
        method: 'PUT',
        path: '/bots/{botId}/block',
        summary: 'Stop a bot from messaging you directly',
      }),
    )
    .input(BotId)
    .output(z.void())
    .handler(async ({ input, context }) => {
      await requireVisibleBot(context.db, input.botId, context.actor.id);
      await context.db
        .insert(botBlocks)
        .values({ userId: context.actor.id, botId: input.botId })
        .onConflictDoNothing();
    }),

  unblock: human
    .meta(
      openapi({
        method: 'DELETE',
        path: '/bots/{botId}/block',
        summary: 'Let a bot message you directly again',
      }),
    )
    .input(BotId)
    .output(z.void())
    .handler(async ({ input, context }) => {
      await context.db
        .delete(botBlocks)
        .where(and(eq(botBlocks.userId, context.actor.id), eq(botBlocks.botId, input.botId)));
    }),
};
