import { and, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botBlocks, bots } from '@opencompany/db/schema';
import { human } from '../../orpc/base.ts';
import { requireMember } from '../workspaces/access.ts';

const BotId = z.object({ botId: z.uuid() });

async function requireVisibleBot(
  context: Parameters<typeof requireMember>[0],
  botId: string,
  userId: string,
) {
  const [bot] = await context
    .select({ workspaceId: bots.workspaceId })
    .from(bots)
    .where(eq(bots.userId, botId));
  if (!bot) throw new ORPCError('NOT_FOUND');
  await requireMember(context, bot.workspaceId, userId);
}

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
