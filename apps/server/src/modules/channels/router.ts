import { memberKind } from '../../auth/actor.ts';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  channelMembers,
  channels as table,
  members,
  mentions,
  messages,
  notifications,
  users,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireCanOpenDirect } from '../bots/direct.ts';
import { requireMember } from '../workspaces/access.ts';
import {
  attachedKinds,
  isAttached,
  isManager,
  requireActive,
  requireChannel,
  requireJoined,
  type ChannelAccess,
} from './access.ts';
import { byPosition, initialPositions, positionAmong } from '../../lib/ordering.ts';
import { requireCategory } from './categories.ts';
import { advanceRead, readStateColumns } from './read-state.ts';
import { inChannel } from '../messages/model.ts';
import { markNotificationsRead } from '../inbox/router.ts';

const Channel = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: z.enum(['public', 'private', 'direct', 'issue', 'document', 'call']),
  name: z.string().nullable(),
  topic: z.string(),
  categoryId: z.uuid().nullable(),
  position: z.string().nullable(),
  createdBy: z.uuid().nullable(),
  archivedAt: z.date().nullable(),
  createdAt: z.date(),
  joined: z.boolean(),
  muted: z.boolean(),
  hidden: z.boolean(),
  lastMessageId: z.uuid().nullable(),
  participantIds: z.array(z.uuid()),
  lastReadMessageId: z.uuid().nullable(),
  unreadCount: z.number().int(),
  mentionCount: z.number().int(),
});

const Name = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);

const Topic = z.string().trim().max(250);

const ChannelId = z.object({ channelId: z.uuid() });

const typingAudienceLimit = 100;

const columns = {
  id: table.id,
  workspaceId: table.workspaceId,
  kind: table.kind,
  name: table.name,
  topic: table.topic,
  categoryId: table.categoryId,
  position: table.position,
  createdBy: table.createdBy,
  archivedAt: table.archivedAt,
  createdAt: table.createdAt,
};

export const channels = {
  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/channels',
        summary: 'Create a channel',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        name: Name,
        kind: z.enum(['public', 'private']).default('public'),
        topic: Topic.default(''),
        categoryId: z.uuid().nullable().default(null),
      }),
    )
    .output(Channel)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      if (input.categoryId) await requireCategory(context.db, input.categoryId, input.workspaceId);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const position = await channelPosition(tx, input.workspaceId, input.categoryId, undefined);
        const [channel] = await tx
          .insert(table)
          .values({ ...input, position, createdBy: context.actor.id })
          .onConflictDoNothing()
          .returning(columns);
        if (!channel) throw new ORPCError('CONFLICT', { message: 'Channel name is taken' });

        await addMembers(tx, channel, [context.actor.id]);
        emit(
          channel.workspaceId,
          {
            type: 'channel.created',
            data: { channelId: channel.id, kind: input.kind, name: channel.name },
          },
          { channelId: channel.id },
        );
        return findChannel(tx, channel.id, context.actor.id);
      });
    }),

  openDirect: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/direct',
        summary: 'Open a direct conversation',
      }),
    )
    .input(z.object({ workspaceId: z.uuid(), userIds: z.array(z.uuid()).min(1).max(8) }))
    .output(Channel)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const participants = [...new Set([context.actor.id, ...input.userIds])].sort();
      const found = await context.db
        .select({ userId: members.userId })
        .from(members)
        .where(
          and(eq(members.workspaceId, input.workspaceId), inArray(members.userId, participants)),
        );
      if (found.length !== participants.length)
        throw new ORPCError('NOT_FOUND', { message: 'Unknown participant' });

      const directKey = participants.join(',');
      const [existing] = await context.db
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.workspaceId, input.workspaceId), eq(table.directKey, directKey)));
      await requireCanOpenDirect(
        context.db,
        context.actor,
        participants.filter((userId) => userId !== context.actor.id),
        Boolean(existing),
      );
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [created] = await tx
          .insert(table)
          .values({
            workspaceId: input.workspaceId,
            kind: 'direct',
            directKey,
            createdBy: context.actor.id,
          })
          .onConflictDoNothing()
          .returning(columns);
        if (created) {
          await addMembers(tx, created, participants);
          emit(
            created.workspaceId,
            {
              type: 'channel.created',
              data: { channelId: created.id, kind: 'direct', name: null },
            },
            { channelId: created.id },
          );
          return findChannel(tx, created.id, context.actor.id);
        }

        const [opened] = await tx
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.workspaceId, input.workspaceId), eq(table.directKey, directKey)));
        await setHidden(tx, opened!.id, context.actor.id, false);
        return findChannel(tx, opened!.id, context.actor.id);
      });
    }),

  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/channels',
        summary: 'List channels you can see',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Channel))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return selectChannels(context.db, context.actor.id)
        .where(
          and(
            eq(table.workspaceId, input.workspaceId),
            notInArray(table.kind, attachedKinds),
            or(eq(table.kind, 'public'), isNotNull(channelMembers.userId)),
          ),
        )
        .orderBy(asc(table.kind), asc(table.name), asc(table.id));
    }),

  get: authenticated
    .meta(openapi({ method: 'GET', path: '/channels/{channelId}', summary: 'Get a channel' }))
    .input(ChannelId)
    .output(Channel)
    .handler(async ({ input, context }) => {
      await requireChannel(context.db, input.channelId, context.actor.id);
      return findChannel(context.db, input.channelId, context.actor.id);
    }),

  markRead: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/read',
        summary: 'Mark a channel as read',
        description: 'Reads up to the given message, or everything when no message is given.',
      }),
    )
    .input(ChannelId.extend({ messageId: z.uuid().optional() }))
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      if (!channel.joined) throw new ORPCError('FORBIDDEN', { message: 'Join the channel first' });
      const [message] = await context.db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.channelId, channel.id),
            input.messageId ? eq(messages.id, input.messageId) : inChannel,
          ),
        )
        .orderBy(desc(messages.id))
        .limit(1);
      if (!message) {
        if (input.messageId) throw new ORPCError('NOT_FOUND', { message: 'Message not found' });
        return;
      }

      await context.events.write(context.actor.id, async (tx, emit) => {
        if (!(await advanceRead(tx, channel.id, context.actor.id, message.id))) return;
        await markNotificationsRead(
          tx,
          emit,
          channel.workspaceId,
          context.actor.id,
          inArray(
            notifications.messageId,
            tx
              .select({ id: messages.id })
              .from(messages)
              .where(
                and(eq(messages.channelId, channel.id), inChannel, lte(messages.id, message.id)),
              ),
          ),
        );
        await tx
          .update(mentions)
          .set({ readAt: new Date() })
          .where(
            and(
              eq(mentions.userId, context.actor.id),
              isNull(mentions.readAt),
              lte(mentions.messageId, message.id),
              inArray(
                mentions.messageId,
                tx
                  .select({ id: messages.id })
                  .from(messages)
                  .where(and(eq(messages.channelId, channel.id), inChannel)),
              ),
            ),
          );
        emit(
          channel.workspaceId,
          { type: 'channel.read', data: { channelId: channel.id, messageId: message.id } },
          { channelId: channel.id, recipientId: context.actor.id },
        );
      });
    }),

  markUnread: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/unread',
        summary: 'Mark a channel as unread from a message',
        description: 'The given message and everything after it count as unread again.',
      }),
    )
    .input(ChannelId.extend({ messageId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      if (!channel.joined) throw new ORPCError('FORBIDDEN', { message: 'Join the channel first' });
      const topLevel = and(eq(messages.channelId, channel.id), inChannel);
      const [target] = await context.db
        .select({ id: messages.id })
        .from(messages)
        .where(and(topLevel, eq(messages.id, input.messageId)));
      if (!target) throw new ORPCError('NOT_FOUND', { message: 'Message not found' });
      const [previous] = await context.db
        .select({ id: messages.id })
        .from(messages)
        .where(and(topLevel, lt(messages.id, target.id)))
        .orderBy(desc(messages.id))
        .limit(1);

      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx
          .update(channelMembers)
          .set({ lastReadMessageId: previous?.id ?? null })
          .where(
            and(
              eq(channelMembers.channelId, channel.id),
              eq(channelMembers.userId, context.actor.id),
            ),
          );
        await tx
          .update(mentions)
          .set({ readAt: null })
          .where(
            and(
              eq(mentions.userId, context.actor.id),
              gte(mentions.messageId, target.id),
              inArray(
                mentions.messageId,
                tx.select({ id: messages.id }).from(messages).where(topLevel),
              ),
            ),
          );
        emit(
          channel.workspaceId,
          { type: 'channel.unread', data: { channelId: channel.id, messageId: target.id } },
          { channelId: channel.id, recipientId: context.actor.id },
        );
      });
    }),

  members: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/channels/{channelId}/members',
        summary: 'List channel members',
      }),
    )
    .input(ChannelId)
    .output(
      z.array(
        z.object({
          userId: z.uuid(),
          kind: z.enum(['human', 'bot']),
          name: z.string(),
          joinedAt: z.date(),
        }),
      ),
    )
    .handler(async ({ input, context }) => {
      await requireChannel(context.db, input.channelId, context.actor.id);
      return context.db
        .select({
          userId: users.id,
          kind: memberKind,
          name: users.name,
          joinedAt: channelMembers.joinedAt,
        })
        .from(channelMembers)
        .innerJoin(users, eq(users.id, channelMembers.userId))
        .where(eq(channelMembers.channelId, input.channelId))
        .orderBy(asc(users.name));
    }),

  join: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/join',
        summary: 'Join a public channel',
      }),
    )
    .input(ChannelId)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      if (channel.kind !== 'public')
        throw new ORPCError('BAD_REQUEST', { message: 'Only public channels can be joined' });
      requireActive(channel);
      await context.events.write(context.actor.id, (tx, emit) =>
        addAndAnnounce(tx, emit, channel, [context.actor.id]),
      );
    }),

  addMember: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/members',
        summary: 'Add someone to a channel',
      }),
    )
    .input(ChannelId.extend({ userId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireStandalone(channel);
      if (channel.kind === 'direct')
        throw new ORPCError('BAD_REQUEST', { message: 'Open a new direct conversation instead' });
      requireJoined(channel);
      await requireMember(context.db, channel.workspaceId, input.userId);
      await context.events.write(context.actor.id, (tx, emit) =>
        addAndAnnounce(tx, emit, channel, [input.userId]),
      );
      void context.announce.membership(channel.id, input.userId, 'added', context.actor.id);
    }),

  leave: authenticated
    .meta(
      openapi({ method: 'POST', path: '/channels/{channelId}/leave', summary: 'Leave a channel' }),
    )
    .input(ChannelId)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireStandalone(channel);
      if (channel.kind === 'direct')
        throw new ORPCError('BAD_REQUEST', { message: 'Direct conversations cannot be left' });
      await context.events.write(context.actor.id, async (tx, emit) => {
        const removed = await tx
          .delete(channelMembers)
          .where(
            and(
              eq(channelMembers.channelId, channel.id),
              eq(channelMembers.userId, context.actor.id),
            ),
          )
          .returning({ userId: channelMembers.userId });
        if (removed.length === 0) return;
        emit(
          channel.workspaceId,
          {
            type: 'channel.member_left',
            data: { channelId: channel.id, userId: context.actor.id },
          },
          { channelId: channel.id },
        );
      });
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/channels/{channelId}',
        summary: 'Rename a channel or change its topic',
        description:
          'Any member can change the topic. Only the creator or workspace admins can rename.',
      }),
    )
    .input(ChannelId.extend({ name: Name.optional(), topic: Topic.optional() }))
    .output(Channel)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireStandalone(channel);
      if (channel.kind === 'direct')
        throw new ORPCError('BAD_REQUEST', { message: 'Direct conversations have no settings' });
      requireJoined(channel);
      if (input.name !== undefined && channel.createdBy !== context.actor.id && !isManager(channel))
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the creator or workspace admins can rename',
        });

      return context.events.write(context.actor.id, async (tx, emit) => {
        if (input.name !== undefined) {
          const [taken] = await tx
            .select({ id: table.id })
            .from(table)
            .where(
              and(
                eq(table.workspaceId, channel.workspaceId),
                eq(table.name, input.name),
                ne(table.id, channel.id),
              ),
            );
          if (taken) throw new ORPCError('CONFLICT', { message: 'Channel name is taken' });
        }
        const changes = { name: input.name, topic: input.topic };
        if (changes.name !== undefined || changes.topic !== undefined) {
          await tx.update(table).set(changes).where(eq(table.id, channel.id));
          emit(
            channel.workspaceId,
            { type: 'channel.updated', data: { channelId: channel.id } },
            { channelId: channel.id },
          );
        }
        return findChannel(tx, channel.id, context.actor.id);
      });
    }),

  setMuted: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/channels/{channelId}/muted',
        summary: 'Mute or unmute a channel for yourself',
        description: 'Muted channels send no push notifications, except when you are mentioned.',
      }),
    )
    .input(ChannelId.extend({ muted: z.boolean() }))
    .output(Channel)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      if (!channel.joined) throw new ORPCError('FORBIDDEN', { message: 'Join the channel first' });
      await context.db
        .update(channelMembers)
        .set({ muted: input.muted })
        .where(
          and(
            eq(channelMembers.channelId, channel.id),
            eq(channelMembers.userId, context.actor.id),
          ),
        );
      return findChannel(context.db, channel.id, context.actor.id);
    }),

  move: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/move',
        summary: 'Move a channel to a category or reorder it',
        description:
          'A null categoryId means uncategorized. Places it after afterId, first when afterId is null, or last when it is left out. Only the creator or workspace admins can move a channel.',
      }),
    )
    .input(
      ChannelId.extend({
        categoryId: z.uuid().nullable(),
        afterId: z.uuid().nullable().optional(),
      }),
    )
    .output(Channel)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireStandalone(channel);
      if (channel.kind === 'direct')
        throw new ORPCError('BAD_REQUEST', { message: 'Direct conversations have no category' });
      if (channel.createdBy !== context.actor.id && !isManager(channel))
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the creator or workspace admins can move a channel',
        });
      if (input.categoryId)
        await requireCategory(context.db, input.categoryId, channel.workspaceId);

      return context.events.write(context.actor.id, async (tx, emit) => {
        const position = await channelPosition(
          tx,
          channel.workspaceId,
          input.categoryId,
          input.afterId,
          channel.id,
        );
        await tx
          .update(table)
          .set({ categoryId: input.categoryId, position })
          .where(eq(table.id, channel.id));
        emit(
          channel.workspaceId,
          { type: 'channel.updated', data: { channelId: channel.id } },
          { channelId: channel.id },
        );
        return findChannel(tx, channel.id, context.actor.id);
      });
    }),

  setHidden: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/channels/{channelId}/hidden',
        summary: 'Hide or show a direct conversation in your sidebar',
        description: 'A hidden conversation shows again when a new message arrives.',
      }),
    )
    .input(ChannelId.extend({ hidden: z.boolean() }))
    .output(Channel)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      if (channel.kind !== 'direct')
        throw new ORPCError('BAD_REQUEST', { message: 'Only direct conversations can be hidden' });
      await setHidden(context.db, channel.id, context.actor.id, input.hidden);
      return findChannel(context.db, channel.id, context.actor.id);
    }),

  typing: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/typing',
        summary: 'Say you are typing or working',
        description: `Send it every few seconds while typing. Bots can add a short status such as "Searching docs…" while they work. Channels with more than ${typingAudienceLimit} members show no typing.`,
      }),
    )
    .input(
      ChannelId.extend({
        threadId: z.uuid().optional(),
        status: z.string().trim().min(1).max(80).optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      const audience = await context.db
        .select({ userId: channelMembers.userId })
        .from(channelMembers)
        .where(eq(channelMembers.channelId, channel.id))
        .limit(typingAudienceLimit + 1);
      if (audience.length > typingAudienceLimit) return;
      await context.live.typing({
        workspaceId: channel.workspaceId,
        channelId: channel.id,
        threadId: input.threadId ?? null,
        userId: context.actor.id,
        status: input.status ?? null,
        audience: audience.map(({ userId }) => userId),
      });
    }),

  archive: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/archive',
        summary: 'Archive a channel',
      }),
    )
    .input(ChannelId)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireStandalone(channel);
      if (channel.kind === 'direct')
        throw new ORPCError('BAD_REQUEST', { message: 'Direct conversations cannot be archived' });
      if (channel.createdBy !== context.actor.id && !isManager(channel)) {
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the creator or workspace admins can archive',
        });
      }
      if (channel.archivedAt) return;
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.update(table).set({ archivedAt: new Date() }).where(eq(table.id, channel.id));
        emit(
          channel.workspaceId,
          { type: 'channel.archived', data: { channelId: channel.id } },
          { channelId: channel.id },
        );
      });
    }),
};

type ChannelRef = { id: string; workspaceId: string };

function requireStandalone(channel: ChannelAccess) {
  if (isAttached(channel.kind))
    throw new ORPCError('BAD_REQUEST', { message: 'Comments follow the item they belong to' });
}

function selectChannels(db: Database, viewerId: string) {
  return db
    .select({
      ...columns,
      joined: sql<boolean>`${channelMembers.userId} is not null`,
      muted: sql<boolean>`coalesce(${channelMembers.muted}, false)`,
      hidden: sql<boolean>`coalesce(${channelMembers.hidden}, false)`,
      lastMessageId: sql<string | null>`(
        select ${messages.id} from ${messages}
        where ${messages.channelId} = ${table.id}
          and (${messages.threadId} is null or ${messages.alsoInChannel})
          and ${messages.deletedAt} is null
        order by ${messages.id} desc
        limit 1
      )`,
      participantIds: sql<string[]>`coalesce(string_to_array(${table.directKey}, ','), '{}')`,
      ...readStateColumns(viewerId),
    })
    .from(table)
    .leftJoin(
      channelMembers,
      and(eq(channelMembers.channelId, table.id), eq(channelMembers.userId, viewerId)),
    );
}

async function setHidden(db: Database, channelId: string, userId: string, hidden: boolean) {
  await db
    .update(channelMembers)
    .set({ hidden })
    .where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.userId, userId)));
}

async function channelPosition(
  tx: Database,
  workspaceId: string,
  categoryId: string | null,
  afterId: string | null | undefined,
  movingId?: string,
) {
  const siblings = await tx
    .select({ id: table.id, name: table.name, position: table.position })
    .from(table)
    .where(
      and(
        eq(table.workspaceId, workspaceId),
        inArray(table.kind, ['public', 'private']),
        isNull(table.archivedAt),
        categoryId ? eq(table.categoryId, categoryId) : isNull(table.categoryId),
      ),
    );
  if (siblings.every(({ position }) => position !== null))
    return positionAmong(siblings as { id: string; position: string }[], afterId, movingId);

  const ordered = siblings.toSorted(
    (a, b) =>
      (a.position === null ? 1 : 0) - (b.position === null ? 1 : 0) ||
      byPosition({ position: a.position ?? '' }, { position: b.position ?? '' }) ||
      (a.name ?? '').localeCompare(b.name ?? ''),
  );
  const keys = initialPositions(ordered.length);
  const placed = ordered.map(({ id }, index) => ({ id, position: keys[index]! }));
  for (const { id, position } of placed)
    await tx.update(table).set({ position }).where(eq(table.id, id));
  return positionAmong(placed, afterId, movingId);
}

async function findChannel(db: Database, channelId: string, viewerId: string) {
  const [channel] = await selectChannels(db, viewerId).where(eq(table.id, channelId));
  return channel!;
}

async function addMembers(tx: Database, channel: ChannelRef, userIds: string[]) {
  const added = await tx
    .insert(channelMembers)
    .values(userIds.map((userId) => ({ channelId: channel.id, userId })))
    .onConflictDoNothing()
    .returning({ userId: channelMembers.userId });
  return added.map(({ userId }) => userId);
}

async function addAndAnnounce(tx: Database, emit: Emit, channel: ChannelRef, userIds: string[]) {
  for (const userId of await addMembers(tx, channel, userIds)) {
    emit(
      channel.workspaceId,
      { type: 'channel.member_joined', data: { channelId: channel.id, userId } },
      { channelId: channel.id },
    );
  }
}
