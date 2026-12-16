import { and, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { messageReactions as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { requireJoined, type ChannelAccess } from '../channels/access.ts';
import { findMessage, requireMessage } from '../messages/access.ts';
import { Message } from '../messages/model.ts';
import { authenticated } from '../../orpc/base.ts';
import type { Emit } from '../../events/log.ts';
import { Emoji } from '../../lib/emoji.ts';

const Input = z.object({ messageId: z.uuid(), emoji: Emoji });
const distinctLimit = 50;

export const reactions = {
  add: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/messages/{messageId}/reactions',
        summary: 'Add a reaction',
      }),
    )
    .input(Input)
    .output(Message)
    .handler(async ({ input, context }) => {
      const { message, channel } = await requireReactable(
        context.db,
        input.messageId,
        context.actor.id,
      );
      return context.events.write(context.actor.id, async (tx, emit) => {
        const used = await tx
          .selectDistinct({ emoji: table.emoji })
          .from(table)
          .where(eq(table.messageId, message.id));
        if (used.length >= distinctLimit && !used.some(({ emoji }) => emoji === input.emoji))
          throw new ORPCError('BAD_REQUEST', { message: 'Too many different reactions' });
        const [added] = await tx
          .insert(table)
          .values({ messageId: message.id, userId: context.actor.id, emoji: input.emoji })
          .onConflictDoNothing()
          .returning({ emoji: table.emoji });
        if (added)
          emitReaction(emit, channel, 'reaction.added', {
            messageId: message.id,
            emoji: input.emoji,
            userId: context.actor.id,
          });
        return findMessage(tx, message.id);
      });
    }),

  remove: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/messages/{messageId}/reactions/{emoji}',
        summary: 'Remove your reaction',
      }),
    )
    .input(Input)
    .output(Message)
    .handler(async ({ input, context }) => {
      const { message, channel } = await requireReactable(
        context.db,
        input.messageId,
        context.actor.id,
      );
      return context.events.write(context.actor.id, async (tx, emit) => {
        const removed = await tx
          .delete(table)
          .where(
            and(
              eq(table.messageId, message.id),
              eq(table.userId, context.actor.id),
              eq(table.emoji, input.emoji),
            ),
          )
          .returning({ emoji: table.emoji });
        if (removed.length > 0)
          emitReaction(emit, channel, 'reaction.removed', {
            messageId: message.id,
            emoji: input.emoji,
            userId: context.actor.id,
          });
        return findMessage(tx, message.id);
      });
    }),
};

async function requireReactable(db: Database, messageId: string, userId: string) {
  const found = await requireMessage(db, messageId, userId);
  requireJoined(found.channel);
  if (found.message.deletedAt) throw new ORPCError('NOT_FOUND');
  return found;
}

type Reaction = { messageId: string; emoji: string; userId: string };

function emitReaction(
  emit: Emit,
  channel: ChannelAccess,
  type: 'reaction.added' | 'reaction.removed',
  data: Reaction,
) {
  emit(channel.workspaceId, { type, data }, { channelId: channel.id });
}
