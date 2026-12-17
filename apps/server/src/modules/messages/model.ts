import { and, eq, inArray, isNull, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { Ui } from '@opencompany/protocol/catalog';
import { events, mentions, messages, notifications } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

export const Attachment = z.object({
  id: z.uuid(),
  name: z.string(),
  contentType: z.string(),
  size: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
});

const Reaction = z.object({ emoji: z.string(), userIds: z.array(z.uuid()) });

const WebhookAuthor = z.object({
  id: z.uuid(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
});

export const ToolUse = z.object({
  id: z.uuid(),
  userId: z.uuid().nullable(),
  tool: z.string().nullable(),
});

export const App = z.object({
  resourceUri: z.string(),
  toolInput: z.record(z.string(), z.json()).nullable(),
  toolResult: z.record(z.string(), z.json()).nullable(),
});

const CallCard = z.object({
  id: z.uuid(),
  startedAt: z.coerce.date(),
  endedAt: z.coerce.date().nullable(),
  participantIds: z.array(z.uuid()),
  presentIds: z.array(z.uuid()),
  messageCount: z.number().int(),
});

export const Message = z.object({
  id: z.uuid(),
  channelId: z.uuid(),
  threadId: z.uuid().nullable(),
  alsoInChannel: z.boolean(),
  threadPreview: z.string().nullable(),
  authorId: z.uuid().nullable(),
  webhook: WebhookAuthor.nullable(),
  toolUse: ToolUse.nullable(),
  call: CallCard.nullable(),
  runId: z.uuid().nullable(),
  body: z.string(),
  ui: Ui.nullable().catch(null),
  app: App.nullable().catch(null),
  streaming: z.boolean(),
  interrupted: z.boolean(),
  replyCount: z.number().int(),
  lastReplyAt: z.date().nullable(),
  replierIds: z.array(z.uuid()),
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

const lastReplyAt = sql<Date | null>`(
  select max(replies.created_at) from messages as replies
  where replies.thread_id = messages.id and replies.deleted_at is null
)`.mapWith(messages.createdAt);

const replierIds = sql<string[]>`coalesce(
  (
    select array_agg(recent.author_id order by recent.last_at desc)
    from (
      select replies.author_id, max(replies.created_at) as last_at
      from messages as replies
      where replies.thread_id = messages.id and replies.deleted_at is null and replies.author_id is not null
      group by replies.author_id
      order by last_at desc
      limit 3
    ) as recent
  ),
  '{}'
)`;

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

const webhook = sql<z.infer<typeof WebhookAuthor> | null>`(
  select json_build_object(
    'id', webhooks.id,
    'name', coalesce(messages.webhook_sender->>'name', webhooks.name),
    'avatarUrl', coalesce(
      messages.webhook_sender->>'avatarUrl',
      '/avatars/webhooks/' || webhooks.id || '/' || (webhooks.avatar->>'id')
    )
  )
  from webhooks where webhooks.id = messages.webhook_id
)`;

export const toolUseOf = (callId: AnyColumn) => sql<z.infer<typeof ToolUse> | null>`(
  select json_build_object('id', bot_calls.id, 'userId', bot_calls.user_id, 'tool', bot_calls.tool)
  from bot_calls where bot_calls.id = ${callId}
)`;

type StoredCallCard = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  participantIds: string[];
  presentIds: string[];
  messageCount: number;
};

const call = sql<StoredCallCard | null>`(
  select json_build_object(
    'id', calls.id,
    'startedAt', calls.started_at,
    'endedAt', calls.ended_at,
    'participantIds', coalesce(
      (select json_agg(user_id order by joined_at) from call_participants where call_id = calls.id),
      '[]'
    ),
    'presentIds', coalesce(
      (
        select json_agg(user_id order by joined_at) from call_participants
        where call_id = calls.id and left_at is null
      ),
      '[]'
    ),
    'messageCount', (
      select count(*) from messages as chat
      where chat.channel_id = calls.chat_channel_id and chat.deleted_at is null
    )
  )
  from calls where calls.card_message_id = messages.id
)`;

export const storedJson = <Shape>(column: { mapFromDriverValue(value: string): unknown }) =>
  sql<Shape | null>`${column}`.mapWith((value: unknown) =>
    value === null ? null : (column.mapFromDriverValue(value as string) as Shape),
  );

export const inChannel = or(isNull(messages.threadId), eq(messages.alsoInChannel, true));

const threadPreview = sql<string | null>`case when ${messages.alsoInChannel} then (
  select left(roots.body, 200) from messages as roots
  where roots.id = messages.thread_id and roots.deleted_at is null
) end`;

export const messageColumns = {
  id: messages.id,
  channelId: messages.channelId,
  threadId: messages.threadId,
  alsoInChannel: messages.alsoInChannel,
  threadPreview,
  authorId: messages.authorId,
  webhook,
  toolUse: toolUseOf(messages.callId),
  call,
  runId: messages.runId,
  body: messages.body,
  ui: storedJson<Ui>(messages.ui),
  app: storedJson<z.infer<typeof App>>(messages.app),
  streaming: messages.streaming,
  interrupted: messages.interrupted,
  replyCount,
  lastReplyAt,
  replierIds,
  mentions: mentioned,
  attachments,
  reactions,
  editedAt: messages.editedAt,
  deletedAt: messages.deletedAt,
  createdAt: messages.createdAt,
};

/** Blanks messages and drops what still points at their content: mentions, notifications and edits. */
export async function retireMessages(tx: Database, channelIds: string[], condition?: SQL) {
  const retired = await tx
    .update(messages)
    .set({ body: '', ui: null, app: null, deletedAt: new Date() })
    .where(and(inArray(messages.channelId, channelIds), condition, isNull(messages.deletedAt)))
    .returning({ id: messages.id });
  const ids = retired.map(({ id }) => id);
  if (ids.length === 0) return;
  await tx.delete(mentions).where(inArray(mentions.messageId, ids));
  await tx.delete(notifications).where(inArray(notifications.messageId, ids));
  await tx
    .update(events)
    .set({ data: sql`${events.data} - 'changes'` })
    .where(
      and(
        inArray(events.channelId, channelIds),
        eq(events.type, 'message.updated'),
        inArray(sql`${events.data} ->> 'messageId'`, ids),
      ),
    );
}
