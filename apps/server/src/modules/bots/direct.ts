import { and, count, eq, gt, inArray, ne } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { botBlocks, channelMembers, messages, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Actor } from '../../auth/actor.ts';

const unansweredPerDay = 20;
const day = 24 * 60 * 60 * 1000;

async function requireNotBlocked(db: Database, botId: string, userIds: string[]) {
  const [blocked] = await db
    .select({ name: users.name })
    .from(botBlocks)
    .innerJoin(users, eq(users.id, botBlocks.userId))
    .where(and(eq(botBlocks.botId, botId), inArray(botBlocks.userId, userIds)))
    .limit(1);
  if (blocked)
    throw new ORPCError('FORBIDDEN', {
      message: `${blocked.name} turned off messages from this bot`,
    });
}

export async function requireCanOpenDirect(
  db: Database,
  actor: Actor,
  participantIds: string[],
  exists: boolean,
) {
  if (actor.kind !== 'bot') return;
  if (!exists && !actor.grant?.scopes.includes('dm:initiate'))
    throw new ORPCError('FORBIDDEN', {
      message: 'This needs the dm:initiate scope',
      data: { scope: 'dm:initiate' },
    });
  await requireNotBlocked(db, actor.id, participantIds);
}

export async function requireCanPostDirect(
  db: Database,
  actor: Actor,
  channel: { id: string; kind: string; createdBy: string | null },
) {
  if (actor.kind !== 'bot' || channel.kind !== 'direct') return;
  const others = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .where(and(eq(channelMembers.channelId, channel.id), ne(channelMembers.userId, actor.id)));
  await requireNotBlocked(
    db,
    actor.id,
    others.map(({ userId }) => userId),
  );
  if (channel.createdBy !== actor.id) return;
  const [answered] = await db
    .select({ id: messages.id })
    .from(messages)
    .innerJoin(users, eq(users.id, messages.authorId))
    .where(and(eq(messages.channelId, channel.id), eq(users.kind, 'human')))
    .limit(1);
  if (answered) return;
  const [sent] = await db
    .select({ total: count() })
    .from(messages)
    .where(
      and(
        eq(messages.channelId, channel.id),
        eq(messages.authorId, actor.id),
        gt(messages.createdAt, new Date(Date.now() - day)),
      ),
    );
  if ((sent?.total ?? 0) >= unansweredPerDay)
    throw new ORPCError('TOO_MANY_REQUESTS', {
      message: `Wait for a reply: bots may send ${unansweredPerDay} messages a day to people who have not answered`,
    });
}
