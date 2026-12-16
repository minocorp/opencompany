import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  channelCategories,
  channelMembers,
  channels as table,
  messages,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { inChannel } from '../messages/model.ts';
import { membershipOf } from './access.ts';
import { readStateColumns } from './read-state.ts';

export const Channel = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: z.enum(['public', 'private', 'direct', 'issue', 'document', 'call']),
  name: z.string().nullable(),
  topic: z.string(),
  categoryId: z.uuid().nullable(),
  position: z.string().nullable(),
  createdBy: z.uuid().nullable(),
  archivedAt: z.date().nullable(),
  createdAt: z.date(),
  joined: z.boolean(),
  muted: z.boolean(),
  hidden: z.boolean(),
  lastMessageId: z.uuid().nullable(),
  participantIds: z.array(z.uuid()),
  lastReadMessageId: z.uuid().nullable(),
  unreadCount: z.number().int(),
  mentionCount: z.number().int(),
});

export const ChannelId = z.object({ channelId: z.uuid() });

export const channelColumns = {
  id: table.id,
  workspaceId: table.workspaceId,
  kind: table.kind,
  name: table.name,
  topic: table.topic,
  categoryId: table.categoryId,
  position: table.position,
  createdBy: table.createdBy,
  archivedAt: table.archivedAt,
  createdAt: table.createdAt,
};

export function selectChannels(db: Database, viewerId: string) {
  return db
    .select({
      ...channelColumns,
      joined: sql<boolean>`${channelMembers.userId} is not null`,
      muted: sql<boolean>`coalesce(${channelMembers.muted}, false)`,
      hidden: sql<boolean>`coalesce(${channelMembers.hidden}, false)`,
      lastMessageId: sql<string | null>`(
        select ${messages.id} from ${messages}
        where ${messages.channelId} = ${table.id}
          and ${inChannel}
          and ${messages.deletedAt} is null
        order by ${messages.id} desc
        limit 1
      )`,
      participantIds: sql<string[]>`coalesce(string_to_array(${table.directKey}, ','), '{}')`,
      ...readStateColumns(viewerId),
    })
    .from(table)
    .leftJoin(channelMembers, membershipOf(table.id, viewerId));
}

export async function findChannel(db: Database, channelId: string, viewerId: string) {
  const [channel] = await selectChannels(db, viewerId).where(eq(table.id, channelId));
  return channel!;
}

export async function requireCategory(db: Database, categoryId: string, workspaceId: string) {
  const [category] = await db
    .select({ id: channelCategories.id })
    .from(channelCategories)
    .where(
      and(eq(channelCategories.id, categoryId), eq(channelCategories.workspaceId, workspaceId)),
    );
  if (!category) throw new ORPCError('NOT_FOUND', { message: 'Category not found' });
}

export async function retireChannels(tx: Database, channelIds: string[]) {
  const now = new Date();
  await tx
    .update(messages)
    .set({ body: '', deletedAt: now })
    .where(and(inArray(messages.channelId, channelIds), isNull(messages.deletedAt)));
  await tx.update(table).set({ archivedAt: now }).where(inArray(table.id, channelIds));
}
