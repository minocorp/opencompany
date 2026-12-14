import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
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
  users,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { authenticated } from '../../orpc/base.ts';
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
import { advanceRead, readStateColumns } from './read-state.ts';

const Channel = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: z.enum(['public', 'private', 'direct', 'issue', 'document']),
  name: z.string().nullable(),
  topic: z.string(),
  createdBy: z.uuid().nullable(),
  archivedAt: z.date().nullable(),
  createdAt: z.date(),
  joined: z.boolean(),
  muted: z.boolean(),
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
      }),
    )
    .output(Channel)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [channel] = await tx
          .insert(table)
          .values({ ...input, createdBy: context.actor.id })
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

        const [existing] = await tx
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.workspaceId, input.workspaceId), eq(table.directKey, directKey)));
        return findChannel(tx, existing!.id, context.actor.id);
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
            input.messageId ? eq(messages.id, input.messageId) : isNull(messages.threadId),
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
                  .where(and(eq(messages.channelId, channel.id), isNull(messages.threadId))),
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
          kind: users.kind,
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

  typing: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/typing',
        summary: 'Say you are typing',
        description: `Send it every few seconds while typing. Channels with more than ${typingAudienceLimit} members show no typing.`,
      }),
    )
    .input(ChannelId.extend({ threadId: z.uuid().optional() }))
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
      participantIds: sql<string[]>`coalesce(string_to_array(${table.directKey}, ','), '{}')`,
      ...readStateColumns(viewerId),
    })
    .from(table)
    .leftJoin(
      channelMembers,
      and(eq(channelMembers.channelId, table.id), eq(channelMembers.userId, viewerId)),
    );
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
