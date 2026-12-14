import { and, eq, isNull, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  callJoinRequests,
  callLinks,
  callParticipants,
  calls,
  channels,
  messages,
  users,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';

const CallParticipant = z.object({
  userId: z.uuid(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  guest: z.boolean(),
  present: z.boolean(),
});

export const Call = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  channelId: z.uuid().nullable(),
  linkId: z.uuid().nullable(),
  title: z.string().nullable(),
  startedBy: z.uuid().nullable(),
  startedAt: z.date(),
  endedAt: z.date().nullable(),
  participants: z.array(CallParticipant),
});

export type Call = z.infer<typeof Call>;

const participants = sql<z.infer<typeof CallParticipant>[]>`coalesce(
  (
    select json_agg(
      json_build_object(
        'userId', users.id,
        'name', users.name,
        'avatarUrl', case when users.avatar is not null
          then '/avatars/' || users.id || '/' || (users.avatar->>'id') end,
        'guest', users.kind = 'guest' or not exists (
          select 1 from members
          where members.workspace_id = calls.workspace_id and members.user_id = users.id
        ),
        'present', call_participants.left_at is null
      ) order by call_participants.joined_at
    )
    from call_participants
    join users on users.id = call_participants.user_id
    where call_participants.call_id = calls.id
  ),
  '[]'
)`;

export const callColumns = {
  id: calls.id,
  workspaceId: calls.workspaceId,
  channelId: calls.channelId,
  linkId: calls.linkId,
  title: callLinks.title,
  startedBy: calls.startedBy,
  startedAt: calls.startedAt,
  endedAt: calls.endedAt,
  participants,
};

export async function findCall(db: Database, callId: string) {
  const [call] = await db
    .select(callColumns)
    .from(calls)
    .leftJoin(callLinks, eq(callLinks.id, calls.linkId))
    .where(eq(calls.id, callId));
  if (!call) throw new ORPCError('NOT_FOUND');
  return call;
}

const linkAlphabet = 'abcdefghijkmnopqrstuvwxyz';

export function generateLinkCode(random: (size: number) => Uint8Array) {
  const letters = [...random(10)].map((byte) => linkAlphabet[byte % linkAlphabet.length]);
  return `${letters.slice(0, 3).join('')}-${letters.slice(3, 7).join('')}-${letters.slice(7).join('')}`;
}

type Place = { channelId: string; linkId?: never } | { linkId: string; channelId?: never };

export async function startCall(
  tx: Database,
  emit: Emit,
  { workspaceId, actorId, ...place }: Place & { workspaceId: string; actorId: string },
) {
  const active = await tx
    .select({ id: calls.id })
    .from(calls)
    .where(
      and(
        place.channelId ? eq(calls.channelId, place.channelId) : eq(calls.linkId, place.linkId!),
        isNull(calls.endedAt),
      ),
    );
  if (active[0]) return { callId: active[0].id, started: false };

  const [chat] = await tx
    .insert(channels)
    .values({
      workspaceId,
      kind: 'call',
      name: `call:${crypto.randomUUID()}`,
      createdBy: actorId,
    })
    .returning({ id: channels.id });
  const [call] = await tx
    .insert(calls)
    .values({
      workspaceId,
      channelId: place.channelId ?? null,
      linkId: place.linkId ?? null,
      chatChannelId: chat!.id,
      startedBy: actorId,
    })
    .returning({ id: calls.id });
  const callId = call!.id;

  if (place.channelId) {
    const [card] = await tx
      .insert(messages)
      .values({ channelId: place.channelId, authorId: actorId, body: 'Started a call' })
      .returning({ id: messages.id });
    await tx.update(calls).set({ cardMessageId: card!.id }).where(eq(calls.id, callId));
    emit(
      workspaceId,
      { type: 'message.created', data: { messageId: card!.id } },
      { channelId: place.channelId },
    );
  }
  if (place.linkId)
    await tx
      .update(callJoinRequests)
      .set({ callId })
      .where(
        and(eq(callJoinRequests.linkId, place.linkId), eq(callJoinRequests.status, 'pending')),
      );
  emit(workspaceId, { type: 'call.started', data: { callId } });
  return { callId, started: true };
}

async function touchCard(tx: Database, emit: Emit, callId: string) {
  const [call] = await tx
    .select({
      workspaceId: calls.workspaceId,
      channelId: calls.channelId,
      cardMessageId: calls.cardMessageId,
    })
    .from(calls)
    .where(eq(calls.id, callId));
  if (!call) return null;
  if (call.channelId && call.cardMessageId)
    emit(
      call.workspaceId,
      { type: 'message.updated', data: { messageId: call.cardMessageId } },
      { channelId: call.channelId },
    );
  return call;
}

export async function markJoined(tx: Database, emit: Emit, callId: string, userId: string) {
  const [active] = await tx
    .select({ id: calls.id })
    .from(calls)
    .where(and(eq(calls.id, callId), isNull(calls.endedAt)));
  const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId));
  if (!active || !user) return;
  await tx
    .insert(callParticipants)
    .values({ callId, userId })
    .onConflictDoUpdate({
      target: [callParticipants.callId, callParticipants.userId],
      set: { leftAt: null },
    });
  const call = await touchCard(tx, emit, callId);
  if (call) emit(call.workspaceId, { type: 'call.updated', data: { callId } });
}

export async function markLeft(tx: Database, emit: Emit, callId: string, userId: string) {
  const [left] = await tx
    .update(callParticipants)
    .set({ leftAt: new Date() })
    .where(
      and(
        eq(callParticipants.callId, callId),
        eq(callParticipants.userId, userId),
        isNull(callParticipants.leftAt),
      ),
    )
    .returning({ userId: callParticipants.userId });
  if (!left) return;
  const call = await touchCard(tx, emit, callId);
  if (call) emit(call.workspaceId, { type: 'call.updated', data: { callId } });
}

export async function endCall(tx: Database, emit: Emit, callId: string) {
  const now = new Date();
  const [ended] = await tx
    .update(calls)
    .set({ endedAt: now })
    .where(and(eq(calls.id, callId), isNull(calls.endedAt)))
    .returning({ id: calls.id });
  if (!ended) return false;
  await tx
    .update(callParticipants)
    .set({ leftAt: now })
    .where(and(eq(callParticipants.callId, callId), isNull(callParticipants.leftAt)));
  await tx
    .update(callJoinRequests)
    .set({ callId: null })
    .where(and(eq(callJoinRequests.callId, callId), eq(callJoinRequests.status, 'pending')));
  const call = await touchCard(tx, emit, callId);
  if (call) emit(call.workspaceId, { type: 'call.ended', data: { callId } });
  return true;
}
