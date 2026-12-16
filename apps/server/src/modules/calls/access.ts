import { and, eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import {
  callJoinRequests,
  callLinks,
  callParticipants,
  calls,
  members,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Actor } from '../../auth/actor.ts';
import type { Media } from './media.ts';
import { requireChannel } from '../channels/access.ts';

export function requireMedia(media: Media | null) {
  if (!media)
    throw new ORPCError('PRECONDITION_FAILED', { message: 'Calls are not set up on this server' });
  return media;
}

export async function requireCall(db: Database, callId: string, actor: Actor) {
  const [call] = await db
    .select({
      id: calls.id,
      workspaceId: calls.workspaceId,
      channelId: calls.channelId,
      linkId: calls.linkId,
      chatChannelId: calls.chatChannelId,
      endedAt: calls.endedAt,
      participant: callParticipants.userId,
      member: members.userId,
    })
    .from(calls)
    .leftJoin(
      callParticipants,
      and(eq(callParticipants.callId, calls.id), eq(callParticipants.userId, actor.id)),
    )
    .leftJoin(
      members,
      and(eq(members.workspaceId, calls.workspaceId), eq(members.userId, actor.id)),
    )
    .where(eq(calls.id, callId));
  if (!call) throw new ORPCError('NOT_FOUND');
  if (call.participant) return call;
  if (call.channelId) {
    if (!call.member) throw new ORPCError('NOT_FOUND');
    await requireChannel(db, call.channelId, actor.id);
    return call;
  }
  if (call.member) return call;
  const [admitted] = await db
    .select({ id: callJoinRequests.id })
    .from(callJoinRequests)
    .where(
      and(
        eq(callJoinRequests.callId, call.id),
        eq(callJoinRequests.userId, actor.id),
        eq(callJoinRequests.status, 'admitted'),
      ),
    );
  if (!admitted) throw new ORPCError('NOT_FOUND');
  return call;
}

export async function requireOpenCall(db: Database, callId: string, actor: Actor) {
  const call = await requireCall(db, callId, actor);
  if (call.endedAt) throw new ORPCError('CONFLICT', { message: 'The call has ended' });
  return call;
}

export async function requireLink(db: Database, code: string) {
  const [link] = await db
    .select({
      id: callLinks.id,
      workspaceId: callLinks.workspaceId,
      title: callLinks.title,
      guestsAllowed: callLinks.guestsAllowed,
      deletedAt: callLinks.deletedAt,
    })
    .from(callLinks)
    .where(eq(callLinks.code, code));
  if (!link || link.deletedAt)
    throw new ORPCError('NOT_FOUND', { message: 'This link has expired' });
  return link;
}
