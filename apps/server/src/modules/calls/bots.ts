import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  bots,
  callBots,
  callParticipants,
  callTranscripts,
  users,
  workspaces,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { botGrant, type Actor } from '../../auth/actor.ts';
import type { Context } from '../../orpc/base.ts';
import { attendee, human } from '../../orpc/base.ts';
import { voiceSecondsToday } from '../bots/usage.ts';
import { requireChannel } from '../channels/access.ts';
import { requireMember } from '../workspaces/access.ts';
import { requireCall, requireMedia } from './access.ts';
import { findCall, markLeft } from './model.ts';

const CallBot = z.object({ callId: z.uuid(), botId: z.uuid() });

const Invitation = z.object({
  status: z.enum(['accepted', 'declined', 'unavailable']),
});

const Segment = z.object({
  segmentId: z.string().min(1).max(128),
  speakerId: z.uuid().nullable(),
  text: z.string().max(10_000),
  final: z.boolean(),
  startedAt: z.coerce.date(),
});

const Transcript = z.object({
  segmentId: z.string(),
  speakerId: z.uuid().nullable(),
  speakerName: z.string().nullable(),
  botId: z.uuid(),
  text: z.string(),
  final: z.boolean(),
  startedAt: z.date(),
});

type Call = Awaited<ReturnType<typeof requireCall>>;

async function announce(context: Context, call: Pick<Call, 'id' | 'workspaceId'>) {
  await context.events.write(context.actor?.id ?? null, async (_tx, emit) => {
    emit(call.workspaceId, { type: 'call.updated', data: { callId: call.id } });
  });
}

export async function seatedBots(db: Database, callId: string) {
  const rows = await db
    .select({ botId: callBots.botId })
    .from(callBots)
    .where(and(eq(callBots.callId, callId), isNull(callBots.removedAt)));
  return rows.map(({ botId }) => botId);
}

async function seatOf(db: Database, callId: string, botId: string) {
  const [seat] = await db
    .select()
    .from(callBots)
    .where(and(eq(callBots.callId, callId), eq(callBots.botId, botId)));
  return seat ?? null;
}

async function requireOpenCall(db: Database, callId: string, actor: Actor) {
  const call = await requireCall(db, callId, actor);
  if (call.endedAt) throw new ORPCError('CONFLICT', { message: 'The call has ended' });
  return call;
}

async function requirePresent(db: Database, callId: string, userId: string) {
  const [present] = await db
    .select({ userId: callParticipants.userId })
    .from(callParticipants)
    .innerJoin(users, eq(users.id, callParticipants.userId))
    .where(
      and(
        eq(callParticipants.callId, callId),
        eq(callParticipants.userId, userId),
        isNull(callParticipants.leftAt),
        sql`${users.kind} <> 'bot'`,
      ),
    );
  if (!present)
    throw new ORPCError('FORBIDDEN', { message: 'Join the call to change what bots can do' });
}

async function requireSeat(db: Database, callId: string, botId: string) {
  const seat = await seatOf(db, callId, botId);
  if (!seat || seat.removedAt) throw new ORPCError('NOT_FOUND', { message: 'The bot is not here' });
  return seat;
}

export async function admitBot(context: Context, call: Call, botId: string) {
  const seat = await seatOf(context.db, call.id, botId);
  if (seat?.removedAt)
    throw new ORPCError('FORBIDDEN', { message: 'Someone removed this bot from the call' });
  if (!seat && !call.channelId)
    throw new ORPCError('FORBIDDEN', { message: 'Someone in the call has to invite this bot' });
  const [bot] = await context.db
    .select({ voiceMinutesPerDay: bots.voiceMinutesPerDay })
    .from(bots)
    .where(eq(bots.userId, botId));
  if (bot?.voiceMinutesPerDay != null) {
    const spoken = await voiceSecondsToday(context.db, botId);
    if (spoken >= bot.voiceMinutesPerDay * 60)
      throw new ORPCError('TOO_MANY_REQUESTS', {
        message: 'This bot used its voice minutes for today',
        data: { quota: 'voiceMinutesPerDay' },
      });
  }
  if (seat) return { listening: seat.listening, muted: seat.muted };
  await context.db
    .insert(callBots)
    .values({ callId: call.id, botId, invitedBy: null })
    .onConflictDoNothing();
  await announce(context, call);
  return { listening: true, muted: false };
}

async function inviteBot(
  context: Context & { actor: Actor },
  call: Call,
  botId: string,
): Promise<z.infer<typeof Invitation>> {
  const [bot] = await context.db
    .select({ workspaceId: bots.workspaceId, name: users.name })
    .from(bots)
    .innerJoin(users, eq(users.id, bots.userId))
    .where(eq(bots.userId, botId));
  if (!bot || bot.workspaceId !== call.workspaceId) throw new ORPCError('NOT_FOUND');
  const grant = await botGrant(context.db, botId);
  if (!grant?.scopes.includes('calls:join'))
    throw new ORPCError('BAD_REQUEST', { message: `${bot.name} can't join calls` });
  if (call.channelId)
    await requireChannel(context.db, call.channelId, botId).catch(() => {
      throw new ORPCError('BAD_REQUEST', { message: `Add ${bot.name} to the channel first` });
    });
  await context.db
    .insert(callBots)
    .values({ callId: call.id, botId, invitedBy: context.actor.id })
    .onConflictDoUpdate({
      target: [callBots.callId, callBots.botId],
      set: { invitedBy: context.actor.id, removedAt: null, removedBy: null },
    });
  await announce(context, call);
  const details = await findCall(context.db, call.id);
  const outcome = await context.bots.invoke({
    botId,
    workspaceId: call.workspaceId,
    userId: context.actor.id,
    type: 'call.invited',
    data: {
      callId: call.id,
      workspaceId: call.workspaceId,
      channelId: details.channelId,
      title: details.title,
      invitedBy: { id: context.actor.id, name: context.actor.name, kind: context.actor.kind },
    },
  });
  const accepted = outcome.status === 'completed' && outcome.result['accepted'] === true;
  if (accepted) return { status: 'accepted' };
  await context.db
    .delete(callBots)
    .where(
      and(
        eq(callBots.callId, call.id),
        eq(callBots.botId, botId),
        isNull(callBots.removedAt),
        sql`not exists (select 1 from ${callParticipants} where ${callParticipants.callId} = ${call.id} and ${callParticipants.userId} = ${botId})`,
      ),
    );
  await announce(context, call);
  return { status: outcome.status === 'completed' ? 'declined' : 'unavailable' };
}

export const callBotProcedures = {
  inviteBot: human
    .meta(
      openapi({
        method: 'POST',
        path: '/calls/{callId}/bots',
        summary: 'Invite a bot into a call',
        description:
          'The bot answers right away. Once it accepts, it joins with `calls.join` and can hear the call until someone turns listening off.',
      }),
    )
    .input(CallBot)
    .output(Invitation)
    .handler(async ({ input, context }) => {
      const call = await requireOpenCall(context.db, input.callId, context.actor);
      await requireMember(context.db, call.workspaceId, context.actor.id);
      await requirePresent(context.db, call.id, context.actor.id);
      return inviteBot(context, call, input.botId);
    }),

  updateBot: attendee
    .meta(
      openapi({
        method: 'PATCH',
        path: '/calls/{callId}/bots/{botId}',
        summary: 'Change what a bot in the call can do',
        description:
          'Anyone in the call can stop a bot from listening or mute it. The bot cannot undo this.',
      }),
    )
    .input(CallBot.extend({ listening: z.boolean().optional(), muted: z.boolean().optional() }))
    .output(z.void())
    .handler(async ({ input, context }) => {
      const media = requireMedia(context.media);
      const call = await requireOpenCall(context.db, input.callId, context.actor);
      await requirePresent(context.db, call.id, context.actor.id);
      const seat = await requireSeat(context.db, call.id, input.botId);
      const permissions = {
        listening: input.listening ?? seat.listening,
        muted: input.muted ?? seat.muted,
      };
      await context.db
        .update(callBots)
        .set(permissions)
        .where(and(eq(callBots.callId, call.id), eq(callBots.botId, input.botId)));
      await media.permit(call.id, input.botId, permissions);
      await announce(context, call);
    }),

  removeBot: attendee
    .meta(
      openapi({
        method: 'DELETE',
        path: '/calls/{callId}/bots/{botId}',
        summary: 'Remove a bot from the call',
        description: 'The bot cannot come back to this call unless someone invites it again.',
      }),
    )
    .input(CallBot)
    .output(z.void())
    .handler(async ({ input, context }) => {
      const media = requireMedia(context.media);
      const call = await requireOpenCall(context.db, input.callId, context.actor);
      await requirePresent(context.db, call.id, context.actor.id);
      await requireSeat(context.db, call.id, input.botId);
      await context.db
        .update(callBots)
        .set({ removedAt: new Date(), removedBy: context.actor.id })
        .where(and(eq(callBots.callId, call.id), eq(callBots.botId, input.botId)));
      await media.remove(call.id, input.botId);
      await context.events.write(context.actor.id, (tx, emit) =>
        markLeft(tx, emit, call.id, input.botId),
      );
      await announce(context, call);
    }),

  transcripts: {
    append: attendee
      .meta(
        openapi({
          method: 'POST',
          path: '/calls/{callId}/transcripts',
          summary: 'Save what was said in a call',
          description:
            'For bots in the call that may listen. Send a segment again with the same `segmentId` to update it, and set `final` once it will not change.',
        }),
      )
      .input(z.object({ callId: z.uuid(), segments: z.array(Segment).min(1).max(100) }))
      .output(z.void())
      .handler(async ({ input, context }) => {
        if (context.actor.kind !== 'bot')
          throw new ORPCError('FORBIDDEN', { message: 'Only bots save transcripts' });
        const call = await requireOpenCall(context.db, input.callId, context.actor);
        const seat = await requireSeat(context.db, call.id, context.actor.id);
        if (!seat.listening)
          throw new ORPCError('FORBIDDEN', { message: 'Listening is turned off for this bot' });
        const [workspace] = await context.db
          .select({ allowed: workspaces.transcriptsAllowed })
          .from(workspaces)
          .where(eq(workspaces.id, call.workspaceId));
        if (!workspace?.allowed)
          throw new ORPCError('FORBIDDEN', {
            message: 'This workspace does not keep call transcripts',
          });
        const [existing] = await context.db
          .select({ segmentId: callTranscripts.segmentId })
          .from(callTranscripts)
          .where(eq(callTranscripts.callId, call.id))
          .limit(1);
        await context.db
          .insert(callTranscripts)
          .values(
            input.segments.map((segment) => ({
              ...segment,
              callId: call.id,
              botId: context.actor.id,
            })),
          )
          .onConflictDoUpdate({
            target: [callTranscripts.callId, callTranscripts.segmentId],
            set: {
              text: sql`excluded.text`,
              final: sql`excluded.final`,
              speakerId: sql`excluded.speaker_id`,
              updatedAt: new Date(),
            },
            setWhere: sql`${callTranscripts.botId} = ${context.actor.id} and not ${callTranscripts.final}`,
          });
        if (!existing) await announce(context, call);
      }),

    list: attendee
      .meta(
        openapi({
          method: 'GET',
          path: '/calls/{callId}/transcripts',
          summary: 'Read what was said in a call',
        }),
      )
      .input(
        z.object({
          callId: z.uuid(),
          after: z.coerce.date().optional(),
          limit: z.coerce.number().int().min(1).max(1000).default(500),
        }),
      )
      .output(z.array(Transcript))
      .handler(async ({ input, context }) => {
        const call = await requireCall(context.db, input.callId, context.actor);
        return context.db
          .select({
            segmentId: callTranscripts.segmentId,
            speakerId: callTranscripts.speakerId,
            speakerName: users.name,
            botId: callTranscripts.botId,
            text: callTranscripts.text,
            final: callTranscripts.final,
            startedAt: callTranscripts.startedAt,
          })
          .from(callTranscripts)
          .leftJoin(users, eq(users.id, callTranscripts.speakerId))
          .where(
            and(
              eq(callTranscripts.callId, call.id),
              input.after ? gt(callTranscripts.startedAt, input.after) : undefined,
            ),
          )
          .orderBy(asc(callTranscripts.startedAt), asc(callTranscripts.segmentId))
          .limit(input.limit);
      }),
  },
};
