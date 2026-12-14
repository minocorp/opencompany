import { eq } from 'drizzle-orm';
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
