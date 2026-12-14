import { and, asc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { channelMembers, channels as table, members, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { authed } from '../../orpc/base.ts';
import { requireMember } from '../workspaces/access.ts';
import { isManager, requireActive, requireChannel, requireJoined } from './access.ts';

const Channel = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: z.enum(['public', 'private', 'direct']),
  name: z.string().nullable(),
  topic: z.string(),
  createdBy: z.uuid().nullable(),
  archivedAt: z.date().nullable(),
  createdAt: z.date(),
  joined: z.boolean(),
});

const Name = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);

const ChannelId = z.object({ channelId: z.uuid() });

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
  create: authed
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
        topic: z.string().trim().max(250).default(''),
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
            data: { channelId: channel.id, kind: channel.kind, name: channel.name },
          },
          channel.id,
        );
        return { ...channel, joined: true };
      });
    }),

  openDirect: authed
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
            created.id,
          );
          return { ...created, joined: true };
        }

        const [existing] = await tx
          .select(columns)
          .from(table)
          .where(and(eq(table.workspaceId, input.workspaceId), eq(table.directKey, directKey)));
        return { ...existing!, joined: true };
      });
    }),

  list: authed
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
      return context.db
        .select({ ...columns, joined: sql<boolean>`${channelMembers.userId} is not null` })
        .from(table)
        .leftJoin(
          channelMembers,
          and(eq(channelMembers.channelId, table.id), eq(channelMembers.userId, context.actor.id)),
        )
        .where(
          and(
            eq(table.workspaceId, input.workspaceId),
            or(eq(table.kind, 'public'), isNotNull(channelMembers.userId)),
          ),
        )
        .orderBy(asc(table.kind), asc(table.name), asc(table.id));
    }),

  get: authed
    .meta(openapi({ method: 'GET', path: '/channels/{channelId}', summary: 'Get a channel' }))
    .input(ChannelId)
    .output(Channel)
    .handler(async ({ input, context }) => {
      const access = await requireChannel(context.db, input.channelId, context.actor.id);
      const [channel] = await context.db
        .select(columns)
        .from(table)
        .where(eq(table.id, input.channelId));
      return { ...channel!, joined: access.joined };
    }),

  members: authed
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

  join: authed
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

  addMember: authed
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
      if (channel.kind === 'direct')
        throw new ORPCError('BAD_REQUEST', { message: 'Open a new direct conversation instead' });
      requireJoined(channel);
      await requireMember(context.db, channel.workspaceId, input.userId);
      await context.events.write(context.actor.id, (tx, emit) =>
        addAndAnnounce(tx, emit, channel, [input.userId]),
      );
    }),

  leave: authed
    .meta(
      openapi({ method: 'POST', path: '/channels/{channelId}/leave', summary: 'Leave a channel' }),
    )
    .input(ChannelId)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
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
          channel.id,
        );
      });
    }),

  archive: authed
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
          channel.id,
        );
      });
    }),
};

type ChannelRef = { id: string; workspaceId: string };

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
      channel.id,
    );
  }
}
