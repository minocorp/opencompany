import { and, eq, isNull } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { messages as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { requireChannel } from '../channels/access.ts';
import { messageColumns } from './model.ts';

export async function findMessage(db: Database, messageId: string) {
  const [message] = await db.select(messageColumns).from(table).where(eq(table.id, messageId));
  if (!message) throw new ORPCError('NOT_FOUND');
  return message;
}

export async function requireMessage(db: Database, messageId: string, userId: string) {
  const [message] = await db
    .select({
      id: table.id,
      channelId: table.channelId,
      authorId: table.authorId,
      deletedAt: table.deletedAt,
    })
    .from(table)
    .where(eq(table.id, messageId));
  if (!message) throw new ORPCError('NOT_FOUND');
  return { message, channel: await requireChannel(db, message.channelId, userId) };
}

export async function requireThreadRoot(db: Database, threadId: string, channelId: string) {
  const [root] = await db
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        eq(table.id, threadId),
        eq(table.channelId, channelId),
        isNull(table.threadId),
        isNull(table.deletedAt),
      ),
    );
  if (!root) throw new ORPCError('NOT_FOUND', { message: 'Thread not found' });
}
