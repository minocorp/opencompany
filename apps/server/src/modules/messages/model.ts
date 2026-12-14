import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { messages } from '@opencompany/db/schema';

export const Message = z.object({
  id: z.uuid(),
  channelId: z.uuid(),
  threadId: z.uuid().nullable(),
  authorId: z.uuid().nullable(),
  body: z.string(),
  replyCount: z.number().int(),
  mentions: z.array(z.uuid()),
  editedAt: z.date().nullable(),
  deletedAt: z.date().nullable(),
  createdAt: z.date(),
});

export type Message = z.infer<typeof Message>;

const replyCount = sql<number>`(
  select count(*) from messages as replies
  where replies.thread_id = messages.id and replies.deleted_at is null
)`.mapWith(Number);

const mentioned = sql<string[]>`coalesce(
  (select array_agg(mentions.user_id order by mentions.user_id) from mentions where mentions.message_id = messages.id),
  '{}'
)`;

export const messageColumns = {
  id: messages.id,
  channelId: messages.channelId,
  threadId: messages.threadId,
  authorId: messages.authorId,
  body: messages.body,
  replyCount,
  mentions: mentioned,
  editedAt: messages.editedAt,
  deletedAt: messages.deletedAt,
  createdAt: messages.createdAt,
};
