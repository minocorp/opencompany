import { and, eq, inArray, ne, notInArray } from 'drizzle-orm';
import { channelMembers, members, mentions } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { isOpen, type ChannelAccess } from '../channels/access.ts';

const pattern = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi;
const limit = 50;

type Channel = Pick<ChannelAccess, 'id' | 'workspaceId' | 'kind'>;

export function parseMentions(body: string) {
  const ids = new Set<string>();
  for (const [, id] of body.matchAll(pattern)) {
    ids.add(id!.toLowerCase());
    if (ids.size === limit) break;
  }
  return [...ids];
}

async function audience(
  tx: Database,
  channel: Channel,
  authorId: string | null,
  candidates: string[],
) {
  if (candidates.length === 0) return [];
  const rows = isOpen(channel.kind)
    ? await tx
        .select({ userId: members.userId })
        .from(members)
        .where(
          and(
            eq(members.workspaceId, channel.workspaceId),
            inArray(members.userId, candidates),
            authorId ? ne(members.userId, authorId) : undefined,
          ),
        )
    : await tx
        .select({ userId: channelMembers.userId })
        .from(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, channel.id),
            inArray(channelMembers.userId, candidates),
            authorId ? ne(channelMembers.userId, authorId) : undefined,
          ),
        );
  return rows.map(({ userId }) => userId);
}

export async function syncMentions(
  tx: Database,
  message: { id: string; authorId: string | null; body: string },
  channel: Channel,
) {
  const userIds = await audience(tx, channel, message.authorId, parseMentions(message.body));
  await tx
    .delete(mentions)
    .where(
      and(
        eq(mentions.messageId, message.id),
        userIds.length > 0 ? notInArray(mentions.userId, userIds) : undefined,
      ),
    );
  if (userIds.length === 0) return;
  await tx
    .insert(mentions)
    .values(userIds.map((userId) => ({ messageId: message.id, userId })))
    .onConflictDoNothing();
}
