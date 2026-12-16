import { and, eq, inArray, or, sql, type SQLWrapper } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { channelMembers, channels, members } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { isManagerRole } from '../workspaces/access.ts';

export type ChannelAccess = Awaited<ReturnType<typeof requireChannel>>;

type Kind = (typeof channels.kind.enumValues)[number];

export const attachedKinds: Kind[] = ['issue', 'document'];

export const isAttached = (kind: Kind) => attachedKinds.includes(kind);

export const openKinds: Kind[] = ['public', ...attachedKinds];

export const isOpen = (kind: Kind) => openKinds.includes(kind);

export const membershipOf = (channelId: string | SQLWrapper, userId: string) =>
  and(eq(channelMembers.channelId, channelId), eq(channelMembers.userId, userId));

export function visibleTo(userId: string) {
  return or(
    inArray(channels.kind, openKinds),
    sql`exists (select 1 from ${channelMembers} where ${membershipOf(channels.id, userId)})`,
  );
}

export async function requireChannel(db: Database, channelId: string, userId: string) {
  const [access] = await db
    .select({
      id: channels.id,
      workspaceId: channels.workspaceId,
      kind: channels.kind,
      createdBy: channels.createdBy,
      archivedAt: channels.archivedAt,
      role: members.role,
      joined: sql<boolean>`${channelMembers.userId} is not null`,
    })
    .from(channels)
    .innerJoin(
      members,
      and(eq(members.workspaceId, channels.workspaceId), eq(members.userId, userId)),
    )
    .leftJoin(channelMembers, membershipOf(channels.id, userId))
    .where(eq(channels.id, channelId));
  if (!access || (!isOpen(access.kind) && !access.joined)) throw new ORPCError('NOT_FOUND');
  return access;
}

export function requireActive(channel: ChannelAccess) {
  if (channel.archivedAt) throw new ORPCError('CONFLICT', { message: 'Channel is archived' });
}

export function requireMembership(channel: ChannelAccess) {
  if (!channel.joined) throw new ORPCError('FORBIDDEN', { message: 'Join the channel first' });
}

export function requireJoined(channel: ChannelAccess) {
  requireActive(channel);
  if (!isAttached(channel.kind)) requireMembership(channel);
}

export function requireStandalone(channel: ChannelAccess) {
  if (isAttached(channel.kind))
    throw new ORPCError('BAD_REQUEST', { message: 'Comments follow the item they belong to' });
}

export function requireNotDirect(channel: ChannelAccess, message: string) {
  if (channel.kind === 'direct') throw new ORPCError('BAD_REQUEST', { message });
}

export function isManager(channel: ChannelAccess) {
  return isManagerRole(channel.role);
}
