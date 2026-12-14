import { and, desc, eq, exists, ilike, inArray, isNull, lt, or } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { z } from 'zod';
import { channelMembers, channels, messages } from '@opencompany/db/schema';
import { authenticated } from '../../orpc/base.ts';
import { Message, messageColumns } from '../messages/model.ts';
import { requireMember } from '../workspaces/access.ts';
import { openKinds } from '../channels/access.ts';

const Query = z.string().trim().min(1).max(200);
const Limit = z.coerce.number().int().min(1).max(100).default(20);

export const search = {
  messages: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/search/messages',
        summary: 'Search messages you can see, newest first',
        description: 'Every word must appear in the message. Matching ignores case.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        query: Query,
        channelId: z.uuid().optional(),
        before: z.uuid().optional(),
        limit: Limit,
      }),
    )
    .output(z.array(Message))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const words = input.query.split(/\s+/).map((word) => `%${escapeLike(word)}%`);
      return context.db
        .select(messageColumns)
        .from(messages)
        .innerJoin(channels, eq(channels.id, messages.channelId))
        .where(
          and(
            eq(channels.workspaceId, input.workspaceId),
            input.channelId ? eq(channels.id, input.channelId) : undefined,
            or(
              inArray(channels.kind, openKinds),
              exists(
                context.db
                  .select({ userId: channelMembers.userId })
                  .from(channelMembers)
                  .where(
                    and(
                      eq(channelMembers.channelId, channels.id),
                      eq(channelMembers.userId, context.actor.id),
                    ),
                  ),
              ),
            ),
            isNull(messages.deletedAt),
            input.before ? lt(messages.id, input.before) : undefined,
            ...words.map((word) => ilike(messages.body, word)),
          ),
        )
        .orderBy(desc(messages.id))
        .limit(input.limit);
    }),
};

function escapeLike(word: string) {
  return word.replaceAll(/[\\%_]/g, (character) => `\\${character}`);
}
