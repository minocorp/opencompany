import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { messages } from '@opencompany/db/schema';

export const Attachment = z.object({
  id: z.uuid(),
  name: z.string(),
  contentType: z.string(),
  size: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
});

const Reaction = z.object({ emoji: z.string(), userIds: z.array(z.uuid()) });

export const Message = z.object({
  id: z.uuid(),
  channelId: z.uuid(),
  threadId: z.uuid().nullable(),
  authorId: z.uuid().nullable(),
  body: z.string(),
  replyCount: z.number().int(),
  mentions: z.array(z.uuid()),
  attachments: z.array(Attachment),
  reactions: z.array(Reaction),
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

const attachments = sql<z.infer<typeof Attachment>[]>`coalesce(
  (
    select json_agg(
      json_build_object(
        'id', files.id, 'name', files.name, 'contentType', files.content_type,
        'size', files.size, 'width', files.width, 'height', files.height
      ) order by files.id
    )
    from files where files.message_id = messages.id and messages.deleted_at is null
  ),
  '[]'
)`;

const reactions = sql<z.infer<typeof Reaction>[]>`coalesce(
  (
    select json_agg(json_build_object('emoji', grouped.emoji, 'userIds', grouped.user_ids) order by grouped.first_at)
    from (
      select emoji, array_agg(user_id order by created_at) as user_ids, min(created_at) as first_at
      from message_reactions
      where message_reactions.message_id = messages.id and messages.deleted_at is null
      group by emoji
    ) as grouped
  ),
  '[]'
)`;

export const messageColumns = {
  id: messages.id,
  channelId: messages.channelId,
  threadId: messages.threadId,
  authorId: messages.authorId,
  body: messages.body,
  replyCount,
  mentions: mentioned,
  attachments,
  reactions,
  editedAt: messages.editedAt,
  deletedAt: messages.deletedAt,
  createdAt: messages.createdAt,
};
