import { memberKind } from '../../auth/actor.ts';
import { and, asc, eq, inArray, notInArray } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { channelMembers, channels as table, members, users } from '@opencompany/db/schema';
import { isUniqueViolation, type Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireCanOpenDirect } from '../bots/direct.ts';
import { requireMember, requireOwnerOrManager } from '../workspaces/access.ts';
import {
  attachedKinds,
  isOpen,
  membershipOf,
  requireActive,
  requireChannel,
  requireJoined,
  requireMembership,
  requireNotDirect,
  requireStandalone,
  visibleTo,
} from './access.ts';
import {
  Channel,
  channelColumns,
  ChannelId,
  findChannel,
  requireCategory,
  selectChannels,
} from './model.ts';
import { channelPosition, move } from './ordering.ts';
import { markRead, markUnread } from './read-state.ts';

const Name = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);

const Topic = z.string().trim().max(250);

const typingAudienceLimit = 100;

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
          .returning(channelColumns);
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
          .returning(channelColumns);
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
          .select({ id: table.id, workspaceId: table.workspaceId })
          .from(table)
          .where(and(eq(table.workspaceId, input.workspaceId), eq(table.directKey, directKey)));
        await addAndAnnounce(tx, emit, opened!, participants);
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
            visibleTo(context.actor.id),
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

  markRead,

  markUnread,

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
      requireNotDirect(channel, 'Open a new direct conversation instead');
      requireJoined(channel);
      await requireMember(context.db, channel.workspaceId, input.userId);
      const added = await context.events.write(context.actor.id, (tx, emit) =>
        addAndAnnounce(tx, emit, channel, [input.userId]),
      );
      if (added.length > 0)
        void context.announce.membership(channel.id, input.userId, context.actor.id);
    }),

  leave: authenticated
    .meta(
      openapi({ method: 'POST', path: '/channels/{channelId}/leave', summary: 'Leave a channel' }),
    )
    .input(ChannelId)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireStandalone(channel);
      requireNotDirect(channel, 'Direct conversations cannot be left');
      await context.events.write(context.actor.id, async (tx, emit) => {
        const removed = await tx
          .delete(channelMembers)
          .where(membershipOf(channel.id, context.actor.id))
          .returning({ userId: channelMembers.userId });
        if (removed.length === 0) return;
        const left = {
          type: 'channel.member_left',
          data: { channelId: channel.id, userId: context.actor.id },
        } as const;
        emit(channel.workspaceId, left, { channelId: channel.id });
        if (!isOpen(channel.kind))
          emit(channel.workspaceId, left, { recipientId: context.actor.id });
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
      requireNotDirect(channel, 'Direct conversations have no settings');
      requireJoined(channel);
      if (input.name !== undefined)
        requireOwnerOrManager(
          channel.createdBy,
          context.actor.id,
          channel.role,
          'Only the creator or workspace admins can rename',
        );

      return context.events.write(context.actor.id, async (tx, emit) => {
        const changes = { name: input.name, topic: input.topic };
        if (changes.name !== undefined || changes.topic !== undefined) {
          await tx
            .update(table)
            .set(changes)
            .where(eq(table.id, channel.id))
            .catch((error: unknown) => {
              if (isUniqueViolation(error))
                throw new ORPCError('CONFLICT', { message: 'Channel name is taken' });
              throw error;
            });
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
      requireMembership(channel);
      await context.db
        .update(channelMembers)
        .set({ muted: input.muted })
        .where(membershipOf(channel.id, context.actor.id));
      return findChannel(context.db, channel.id, context.actor.id);
    }),

  move,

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
      requireNotDirect(channel, 'Direct conversations cannot be archived');
      requireOwnerOrManager(
        channel.createdBy,
        context.actor.id,
        channel.role,
        'Only the creator or workspace admins can archive',
      );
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

async function setHidden(db: Database, channelId: string, userId: string, hidden: boolean) {
  await db.update(channelMembers).set({ hidden }).where(membershipOf(channelId, userId));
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
  const added = await addMembers(tx, channel, userIds);
  for (const userId of added) {
    emit(
      channel.workspaceId,
      { type: 'channel.member_joined', data: { channelId: channel.id, userId } },
      { channelId: channel.id },
    );
  }
  return added;
}
