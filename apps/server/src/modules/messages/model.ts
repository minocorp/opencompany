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
  editedAt: z.date().nullable(),
  deletedAt: z.date().nullable(),
  createdAt: z.date(),
});

export type Message = z.infer<typeof Message>;

const replyCount = sql<number>`(
  select count(*) from messages as replies
  where replies.thread_id = messages.id and replies.deleted_at is null
)`.mapWith(Number);

export const messageColumns = {
  id: messages.id,
  channelId: messages.channelId,
  threadId: messages.threadId,
  authorId: messages.authorId,
  body: messages.body,
  replyCount,
  editedAt: messages.editedAt,
  deletedAt: messages.deletedAt,
  createdAt: messages.createdAt,
};
