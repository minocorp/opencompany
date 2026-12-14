import { and, count, eq, inArray, isNull, or } from 'drizzle-orm';
import {
  channelMembers,
  channels,
  files,
  members,
  mentions,
  messages,
  users,
  workspaces,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { parseMentions } from '../modules/messages/mentions.ts';

type Notification = { title: string; body: string; url: string; tag: string };

export type Delivery = { userIds: string[]; notification: Notification };

type Sent = Awaited<ReturnType<typeof findSent>>;

const previewLength = 180;

export async function recipientsOf(db: Database, messageId: string): Promise<Delivery | null> {
  const message = await findSent(db, messageId);
  if (!message?.authorId || message.deletedAt) return null;

  const followers = new Set([
    ...(message.kind === 'direct' ? await channelAudience(db, message.channelId) : []),
    ...(message.threadId ? await threadParticipants(db, message.threadId) : []),
  ]);
  for (const userId of await mutedIn(db, message.channelId)) followers.delete(userId);
  const candidates = new Set([...(await mentioned(db, message.id)), ...followers]);
  candidates.delete(message.authorId);
  const userIds = await visibleTo(db, message, [...candidates]);
  if (userIds.length === 0) return null;

  return { userIds, notification: await describe(db, message) };
}

async function findSent(db: Database, messageId: string) {
  const [message] = await db
    .select({
      id: messages.id,
      body: messages.body,
      threadId: messages.threadId,
      channelId: messages.channelId,
      authorId: messages.authorId,
      deletedAt: messages.deletedAt,
      authorName: users.name,
      kind: channels.kind,
      channelName: channels.name,
      workspaceId: channels.workspaceId,
      slug: workspaces.slug,
    })
    .from(messages)
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .innerJoin(workspaces, eq(workspaces.id, channels.workspaceId))
    .leftJoin(users, eq(users.id, messages.authorId))
    .where(eq(messages.id, messageId));
  return message;
}

async function mentioned(db: Database, messageId: string) {
  const rows = await db
    .select({ userId: mentions.userId })
    .from(mentions)
    .where(eq(mentions.messageId, messageId));
  return rows.map(({ userId }) => userId);
}

async function channelAudience(db: Database, channelId: string) {
  const rows = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .where(eq(channelMembers.channelId, channelId));
  return rows.map(({ userId }) => userId);
}

async function mutedIn(db: Database, channelId: string) {
  const rows = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.muted, true)));
  return rows.map(({ userId }) => userId);
}

async function threadParticipants(db: Database, threadId: string) {
  const rows = await db
    .selectDistinct({ authorId: messages.authorId })
    .from(messages)
    .where(
      and(
        or(eq(messages.id, threadId), eq(messages.threadId, threadId)),
        isNull(messages.deletedAt),
      ),
    );
  return rows.flatMap(({ authorId }) => (authorId ? [authorId] : []));
}

async function visibleTo(db: Database, message: NonNullable<Sent>, candidates: string[]) {
  if (candidates.length === 0) return [];
  const rows =
    message.kind === 'public'
      ? await db
          .select({ userId: members.userId })
          .from(members)
          .where(
            and(eq(members.workspaceId, message.workspaceId), inArray(members.userId, candidates)),
          )
      : await db
          .select({ userId: channelMembers.userId })
          .from(channelMembers)
          .where(
            and(
              eq(channelMembers.channelId, message.channelId),
              inArray(channelMembers.userId, candidates),
            ),
          );
  return rows.map(({ userId }) => userId);
}

async function describe(db: Database, message: NonNullable<Sent>): Promise<Notification> {
  const author = message.authorName ?? 'Someone';
  const place = message.kind === 'direct' ? author : `#${message.channelName}`;
  const text = await preview(db, message);
  return {
    title: message.threadId ? `Thread in ${place}` : place,
    body: message.kind === 'direct' && !message.threadId ? text : `${author}: ${text}`,
    url: `/${message.slug}/c/${message.channelId}${message.threadId ? `?thread=${message.threadId}` : ''}`,
    tag: message.threadId ?? message.channelId,
  };
}

async function preview(db: Database, message: NonNullable<Sent>) {
  const mentionIds = parseMentions(message.body);
  const names = new Map(
    mentionIds.length === 0
      ? []
      : (
          await db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(inArray(users.id, mentionIds))
        ).map(({ id, name }) => [id, name]),
  );
  const text = message.body
    .replaceAll(
      /<@([0-9a-f-]{36})>/gi,
      (_, id: string) => `@${names.get(id.toLowerCase()) ?? 'someone'}`,
    )
    .replaceAll(/\*\*|__|~~|`/g, '')
    .replaceAll(/^[#>]+\s*/gm, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  if (text) return text.length > previewLength ? `${text.slice(0, previewLength)}…` : text;
  const [{ attached } = { attached: 0 }] = await db
    .select({ attached: count() })
    .from(files)
    .where(eq(files.messageId, message.id));
  return attached > 0 ? 'Sent an attachment' : '';
}
