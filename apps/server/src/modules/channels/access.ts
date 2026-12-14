import { and, eq, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { channelMembers, channels, members } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

export type ChannelAccess = Awaited<ReturnType<typeof requireChannel>>;

type Kind = (typeof channels.kind.enumValues)[number];

export const attachedKinds: Kind[] = ['issue', 'document'];

export const isAttached = (kind: Kind) => attachedKinds.includes(kind);

export const openKinds: Kind[] = ['public', ...attachedKinds];

export const isOpen = (kind: Kind) => openKinds.includes(kind);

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
    .leftJoin(
      channelMembers,
      and(eq(channelMembers.channelId, channels.id), eq(channelMembers.userId, userId)),
    )
    .where(eq(channels.id, channelId));
  if (!access || (!isOpen(access.kind) && !access.joined)) throw new ORPCError('NOT_FOUND');
  return access;
}

export function requireActive(channel: ChannelAccess) {
  if (channel.archivedAt) throw new ORPCError('CONFLICT', { message: 'Channel is archived' });
}

export function requireJoined(channel: ChannelAccess) {
  requireActive(channel);
  if (!isAttached(channel.kind) && !channel.joined)
    throw new ORPCError('FORBIDDEN', { message: 'Join the channel first' });
}

export function isManager(channel: ChannelAccess) {
  return channel.role === 'owner' || channel.role === 'admin';
}
