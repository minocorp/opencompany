import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, exists, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  callJoinRequests as requests,
  callLinks as links,
  callParticipants,
  calls as table,
  channelMembers,
  channels,
  members,
  messages,
  users,
  workspaces,
} from '@opencompany/db/schema';
import type { Context } from '../../orpc/base.ts';
import { attendee, authenticated, procedure } from '../../orpc/base.ts';
import { requireChannel, requireJoined } from '../channels/access.ts';
import { Message, messageColumns } from '../messages/model.ts';
import { notifyMessage } from '../messages/notify.ts';
import { requireMember, requireOwnerOrManager } from '../workspaces/access.ts';
import { requireCall, requireLink, requireMedia, requireOpenCall } from './access.ts';
import { admitBot, callBotProcedures } from './bots.ts';
import {
  Call,
  callColumns,
  callScope,
  endCall,
  findCall,
  generateLinkCode,
  startCall,
} from './model.ts';

const CallId = z.object({ callId: z.uuid() });
const LinkId = z.object({ linkId: z.uuid() });
const Code = z.object({ code: z.string().regex(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/) });
const Title = z.string().trim().min(1).max(120);
const callableKinds = new Set(['public', 'private', 'direct']);
const recentLimit = 30;

const CallLink = z.object({
  id: z.uuid(),
  code: z.string(),
  title: z.string(),
  guestsAllowed: z.boolean(),
  createdBy: z.uuid().nullable(),
  createdAt: z.date(),
  activeCallId: z.uuid().nullable(),
});

const JoinRequest = z.object({
  id: z.uuid(),
  status: z.enum(['pending', 'admitted', 'denied']),
  callId: z.uuid().nullable(),
});

const PendingRequest = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  createdAt: z.date(),
});

const linkColumns = {
  id: links.id,
  code: links.code,
  title: links.title,
  guestsAllowed: links.guestsAllowed,
  createdBy: links.createdBy,
  createdAt: links.createdAt,
  activeCallId: sql<string | null>`(
    select calls.id from calls where calls.link_id = call_links.id and calls.ended_at is null
  )`,
};

const requestColumns = { id: requests.id, status: requests.status, callId: requests.callId };

async function openRoom(context: Context, callId: string, started: boolean) {
  const media = requireMedia(context.media);
  if (!started) return;
  try {
    await media.open(callId);
  } catch (error) {
    await context.events.write(null, (tx, emit) => endCall(tx, emit, callId));
    context.logger.error({ err: error, callId }, 'media server refused the call');
    throw new ORPCError('SERVICE_UNAVAILABLE', { message: 'The call server is not reachable' });
  }
}

async function findLink(db: Context['db'], linkId: string) {
  const [link] = await db.select(linkColumns).from(links).where(eq(links.id, linkId));
  if (!link) throw new ORPCError('NOT_FOUND');
  return link;
}

async function requireOwnLink(context: Context & { actor: { id: string } }, linkId: string) {
  const [link] = await context.db
    .select({
      id: links.id,
      workspaceId: links.workspaceId,
      createdBy: links.createdBy,
      deletedAt: links.deletedAt,
    })
    .from(links)
    .where(eq(links.id, linkId));
  if (!link || link.deletedAt) throw new ORPCError('NOT_FOUND');
  const role = await requireMember(context.db, link.workspaceId, context.actor.id);
  requireOwnerOrManager(
    link.createdBy,
    context.actor.id,
    role,
    'Only the creator or an admin can change this link',
  );
  return link;
}

export const calls = {
  available: authenticated
    .meta(openapi({ method: 'GET', path: '/calls/available', summary: 'Whether calls are set up' }))
    .output(z.object({ available: z.boolean() }))
    .handler(({ context }) => ({ available: context.media !== null })),

  active: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/calls',
        summary: 'List calls happening now that you can join',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Call))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select(callColumns)
        .from(table)
        .leftJoin(links, eq(links.id, table.linkId))
        .leftJoin(channels, eq(channels.id, table.channelId))
        .where(
          and(
            eq(table.workspaceId, input.workspaceId),
            isNull(table.endedAt),
            or(
              isNotNull(table.linkId),
              eq(channels.kind, 'public'),
              exists(
                context.db
                  .select({ userId: channelMembers.userId })
                  .from(channelMembers)
                  .where(
                    and(
                      eq(channelMembers.channelId, table.channelId),
                      eq(channelMembers.userId, context.actor.id),
                    ),
                  ),
              ),
            ),
          ),
        )
        .orderBy(asc(table.startedAt));
    }),

  recent: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/calls/recent',
        summary: 'List ended calls you were in or missed, newest first',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Call))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const attended = context.db
        .select({ userId: callParticipants.userId })
        .from(callParticipants)
        .where(
          and(eq(callParticipants.callId, table.id), eq(callParticipants.userId, context.actor.id)),
        );
      const inConversation = context.db
        .select({ userId: channelMembers.userId })
        .from(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, table.channelId),
            eq(channelMembers.userId, context.actor.id),
          ),
        );
      return context.db
        .select(callColumns)
        .from(table)
        .leftJoin(links, eq(links.id, table.linkId))
        .leftJoin(channels, eq(channels.id, table.channelId))
        .where(
          and(
            eq(table.workspaceId, input.workspaceId),
            isNotNull(table.endedAt),
            or(exists(attended), and(eq(channels.kind, 'direct'), exists(inConversation))),
          ),
        )
        .orderBy(desc(table.startedAt))
        .limit(recentLimit);
    }),

  get: attendee
    .meta(openapi({ method: 'GET', path: '/calls/{callId}', summary: 'Get a call' }))
    .input(CallId)
    .output(Call)
    .handler(async ({ input, context }) => {
      await requireCall(context.db, input.callId, context.actor);
      return findCall(context.db, input.callId);
    }),

  start: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/calls',
        summary: 'Start a call in a channel, or get the one already going',
      }),
    )
    .input(z.object({ channelId: z.uuid() }))
    .output(Call)
    .handler(async ({ input, context }) => {
      requireMedia(context.media);
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      if (!callableKinds.has(channel.kind))
        throw new ORPCError('BAD_REQUEST', { message: 'Calls start in channels and messages' });
      const { callId, started, cardMessageId } = await context.events.write(
        context.actor.id,
        async (tx, emit) => {
          await tx
            .select({ id: channels.id })
            .from(channels)
            .where(eq(channels.id, channel.id))
            .for('no key update');
          return startCall(tx, emit, {
            workspaceId: channel.workspaceId,
            channelId: channel.id,
            actorId: context.actor.id,
          });
        },
      );
      await openRoom(context, callId, started);
      if (cardMessageId) notifyMessage(context, cardMessageId);
      if (started && channel.kind === 'direct') void context.push.notifyCall(callId);
      return findCall(context.db, callId);
    }),

  join: attendee
    .meta(
      openapi({
        method: 'POST',
        path: '/calls/{callId}/join',
        summary: 'Get a token to connect to a call',
        description:
          'Connect a LiveKit client to `url` with `token`; this server forwards `/rtc` to the media server.',
      }),
    )
    .input(CallId)
    .output(z.object({ url: z.string(), token: z.string() }))
    .handler(async ({ input, context }) => {
      const media = requireMedia(context.media);
      const call = await requireOpenCall(context.db, input.callId, context.actor);
      const permissions =
        context.actor.kind === 'bot' ? await admitBot(context, call, context.actor.id) : undefined;
      return {
        url: context.publicUrl,
        token: await media.token(call.id, context.actor, permissions),
      };
    }),

  ...callBotProcedures,

  decline: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/calls/{callId}/decline',
        summary: 'Decline a ringing call',
      }),
    )
    .input(CallId)
    .handler(async ({ input, context }) => {
      const call = await requireCall(context.db, input.callId, context.actor);
      if (call.endedAt) return;
      await context.events.write(context.actor.id, async (_tx, emit) => {
        emit(
          call.workspaceId,
          { type: 'call.declined', data: { callId: call.id, userId: context.actor.id } },
          callScope(call.channelId),
        );
      });
    }),

  messages: attendee
    .meta(openapi({ method: 'GET', path: '/calls/{callId}/messages', summary: 'List call chat' }))
    .input(CallId)
    .output(z.array(Message))
    .handler(async ({ input, context }) => {
      const call = await requireCall(context.db, input.callId, context.actor);
      const latest = await context.db
        .select(messageColumns)
        .from(messages)
        .where(and(eq(messages.channelId, call.chatChannelId), isNull(messages.deletedAt)))
        .orderBy(desc(messages.id))
        .limit(200);
      return latest.toReversed();
    }),

  send: attendee
    .meta(
      openapi({ method: 'POST', path: '/calls/{callId}/messages', summary: 'Write in call chat' }),
    )
    .input(CallId.extend({ body: z.string().trim().min(1).max(4000) }))
    .output(Message)
    .handler(async ({ input, context }) => {
      const call = await requireOpenCall(context.db, input.callId, context.actor);
      const [created] = await context.db
        .insert(messages)
        .values({ channelId: call.chatChannelId, authorId: context.actor.id, body: input.body })
        .returning({ id: messages.id });
      const [message] = await context.db
        .select(messageColumns)
        .from(messages)
        .where(eq(messages.id, created!.id));
      void context.media?.notify(call.id, 'chat').catch(() => {});
      return message!;
    }),

  requests: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/calls/{callId}/requests',
        summary: 'List people asking to join',
      }),
    )
    .input(CallId)
    .output(z.array(PendingRequest))
    .handler(async ({ input, context }) => {
      const call = await requireCall(context.db, input.callId, context.actor);
      if (!call.linkId || call.endedAt) return [];
      await requireMember(context.db, call.workspaceId, context.actor.id);
      return context.db
        .select({
          id: requests.id,
          userId: requests.userId,
          name: users.name,
          createdAt: requests.createdAt,
        })
        .from(requests)
        .innerJoin(users, eq(users.id, requests.userId))
        .where(and(eq(requests.callId, call.id), eq(requests.status, 'pending')))
        .orderBy(asc(requests.createdAt));
    }),

  decide: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/call-requests/{requestId}/decide',
        summary: 'Let someone in, or turn them away',
      }),
    )
    .input(z.object({ requestId: z.uuid(), admit: z.boolean() }))
    .handler(async ({ input, context }) => {
      const [request] = await context.db
        .select({ callId: requests.callId, status: requests.status })
        .from(requests)
        .where(eq(requests.id, input.requestId));
      if (!request?.callId) throw new ORPCError('NOT_FOUND');
      const call = await requireCall(context.db, request.callId, context.actor);
      await requireMember(context.db, call.workspaceId, context.actor.id);
      if (request.status !== 'pending') return;
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx
          .update(requests)
          .set({
            status: input.admit ? 'admitted' : 'denied',
            decidedBy: context.actor.id,
            decidedAt: new Date(),
          })
          .where(and(eq(requests.id, input.requestId), eq(requests.status, 'pending')));
        emit(
          call.workspaceId,
          { type: 'call.updated', data: { callId: call.id } },
          callScope(call.channelId),
        );
      });
      void context.media?.notify(call.id, 'requests').catch(() => {});
    }),
};

export const callLinks = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/call-links',
        summary: 'List call links',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(CallLink))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select(linkColumns)
        .from(links)
        .where(and(eq(links.workspaceId, input.workspaceId), isNull(links.deletedAt)))
        .orderBy(desc(links.createdAt));
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/call-links',
        summary: 'Make a call link to share',
      }),
    )
    .input(
      z.object({ workspaceId: z.uuid(), title: Title, guestsAllowed: z.boolean().default(true) }),
    )
    .output(CallLink)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const linkId = await context.events.write(context.actor.id, async (tx, emit) => {
        const [created] = await tx
          .insert(links)
          .values({
            workspaceId: input.workspaceId,
            code: generateLinkCode((size) => randomBytes(size)),
            title: input.title,
            guestsAllowed: input.guestsAllowed,
            createdBy: context.actor.id,
          })
          .returning({ id: links.id });
        emit(input.workspaceId, { type: 'call_link.created', data: { linkId: created!.id } });
        return created!.id;
      });
      return findLink(context.db, linkId);
    }),

  update: authenticated
    .meta(openapi({ method: 'PATCH', path: '/call-links/{linkId}', summary: 'Change a call link' }))
    .input(LinkId.extend({ title: Title.optional(), guestsAllowed: z.boolean().optional() }))
    .output(CallLink)
    .handler(async ({ input, context }) => {
      const link = await requireOwnLink(context, input.linkId);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx
          .update(links)
          .set({
            ...(input.title !== undefined && { title: input.title }),
            ...(input.guestsAllowed !== undefined && { guestsAllowed: input.guestsAllowed }),
          })
          .where(eq(links.id, link.id));
        emit(link.workspaceId, { type: 'call_link.updated', data: { linkId: link.id } });
      });
      return findLink(context.db, link.id);
    }),

  delete: authenticated
    .meta(
      openapi({ method: 'DELETE', path: '/call-links/{linkId}', summary: 'Retire a call link' }),
    )
    .input(LinkId)
    .handler(async ({ input, context }) => {
      const link = await requireOwnLink(context, input.linkId);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.update(links).set({ deletedAt: new Date() }).where(eq(links.id, link.id));
        await tx
          .update(requests)
          .set({ status: 'denied', decidedAt: new Date() })
          .where(and(eq(requests.linkId, link.id), eq(requests.status, 'pending')));
        emit(link.workspaceId, { type: 'call_link.deleted', data: { linkId: link.id } });
      });
    }),

  lookup: procedure
    .meta(openapi({ method: 'GET', path: '/call-links/{code}', summary: 'Look up a call link' }))
    .input(Code)
    .output(
      z.object({
        title: z.string(),
        workspace: z.object({ name: z.string(), slug: z.string() }),
        guestsAllowed: z.boolean(),
        access: z.enum(['member', 'outsider', 'anonymous']),
        activeCallId: z.uuid().nullable(),
      }),
    )
    .handler(async ({ input, context }) => {
      const link = await requireLink(context.db, input.code);
      const [workspace] = await context.db
        .select({ name: workspaces.name, slug: workspaces.slug })
        .from(workspaces)
        .where(eq(workspaces.id, link.workspaceId));
      const [membership] = context.actor
        ? await context.db
            .select({ userId: members.userId })
            .from(members)
            .where(
              and(eq(members.workspaceId, link.workspaceId), eq(members.userId, context.actor.id)),
            )
        : [];
      const access = membership ? 'member' : context.actor ? 'outsider' : 'anonymous';
      const { activeCallId } = await findLink(context.db, link.id);
      return {
        title: link.title,
        workspace: workspace!,
        guestsAllowed: link.guestsAllowed,
        access,
        activeCallId: access === 'member' ? activeCallId : null,
      };
    }),

  enter: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/call-links/{code}/enter',
        summary: 'Start or join the call of a link as a member',
      }),
    )
    .input(Code)
    .output(Call)
    .handler(async ({ input, context }) => {
      requireMedia(context.media);
      const link = await requireLink(context.db, input.code);
      await requireMember(context.db, link.workspaceId, context.actor.id);
      const { callId, started } = await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.select({ id: links.id }).from(links).where(eq(links.id, link.id)).for('update');
        return startCall(tx, emit, {
          workspaceId: link.workspaceId,
          linkId: link.id,
          actorId: context.actor.id,
        });
      });
      await openRoom(context, callId, started);
      return findCall(context.db, callId);
    }),

  knock: attendee
    .meta(
      openapi({
        method: 'POST',
        path: '/call-links/{code}/knock',
        summary: 'Ask to join the call of a link',
      }),
    )
    .input(Code)
    .output(JoinRequest)
    .handler(async ({ input, context }) => {
      requireMedia(context.media);
      const link = await requireLink(context.db, input.code);
      const [membership] = await context.db
        .select({ userId: members.userId })
        .from(members)
        .where(
          and(eq(members.workspaceId, link.workspaceId), eq(members.userId, context.actor.id)),
        );
      if (membership)
        throw new ORPCError('BAD_REQUEST', { message: 'Members join the call directly' });
      if (!link.guestsAllowed)
        throw new ORPCError('FORBIDDEN', { message: 'This call is for workspace members only' });
      const { request, activeCallId } = await context.events.write(
        context.actor.id,
        async (tx, emit) => {
          await tx.select({ id: links.id }).from(links).where(eq(links.id, link.id)).for('update');
          const [active] = await tx
            .select({ id: table.id })
            .from(table)
            .where(and(eq(table.linkId, link.id), isNull(table.endedAt)));
          const [waiting] = await tx
            .select(requestColumns)
            .from(requests)
            .where(
              and(
                eq(requests.linkId, link.id),
                eq(requests.userId, context.actor.id),
                eq(requests.status, 'pending'),
              ),
            );
          const [request] = waiting
            ? [waiting]
            : await tx
                .insert(requests)
                .values({ linkId: link.id, callId: active?.id ?? null, userId: context.actor.id })
                .returning(requestColumns);
          emit(link.workspaceId, {
            type: 'call.knocked',
            data: { linkId: link.id, requestId: request!.id },
          });
          return { request: request!, activeCallId: active?.id ?? null };
        },
      );
      if (activeCallId) void context.media?.notify(activeCallId, 'requests').catch(() => {});
      return request;
    }),

  request: attendee
    .meta(
      openapi({
        method: 'GET',
        path: '/call-requests/{requestId}',
        summary: 'Check whether you were let in',
      }),
    )
    .input(z.object({ requestId: z.uuid() }))
    .output(JoinRequest)
    .handler(async ({ input, context }) => {
      const [request] = await context.db
        .select(requestColumns)
        .from(requests)
        .where(and(eq(requests.id, input.requestId), eq(requests.userId, context.actor.id)));
      if (!request) throw new ORPCError('NOT_FOUND');
      return request;
    }),
};
