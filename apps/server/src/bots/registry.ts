import {
  and,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  notExists,
  or,
  sql,
  type SQLWrapper,
  desc,
} from 'drizzle-orm';
import { botConnections, botDeliveries } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Connection } from './shared.ts';

/**
 * Started connections on every instance, with the event types each takes, so any instance can
 * tell whether some connection of a bot would take an event.
 */
const upFor = 60_000;

const up = () => gt(botConnections.expiresAt, sql`now()`);

const takes = (type: SQLWrapper | string) =>
  or(isNull(botConnections.types), sql`${type} = any(${botConnections.types})`);

/** Marks started connections as up for another minute, adding back any whose row went missing. */
export async function register(db: Database, started: Connection[]) {
  if (started.length === 0) return;
  await db
    .insert(botConnections)
    .values(
      started.map((connection) => ({
        id: connection.id,
        botId: connection.botId,
        types: connection.types ? [...connection.types] : null,
        expiresAt: new Date(Date.now() + upFor),
      })),
    )
    .onConflictDoUpdate({
      target: botConnections.id,
      set: { expiresAt: sql`excluded.expires_at` },
    });
}

export async function unregister(db: Database, connectionIds: string[]) {
  if (connectionIds.length > 0)
    await db.delete(botConnections).where(inArray(botConnections.id, connectionIds));
}

export async function isUp(db: Database, connectionId: string) {
  const [row] = await db
    .select({ id: botConnections.id })
    .from(botConnections)
    .where(and(eq(botConnections.id, connectionId), up()));
  return Boolean(row);
}

export async function purgeExpired(db: Database) {
  await db.delete(botConnections).where(lte(botConnections.expiresAt, sql`now()`));
}

export async function takerOf(db: Database, connection: Connection, type: string) {
  const [other] = await db
    .select({ id: botConnections.id })
    .from(botConnections)
    .where(
      and(
        eq(botConnections.botId, connection.botId),
        ne(botConnections.id, connection.id),
        up(),
        takes(type),
      ),
    )
    // Live instances refresh their rows, so a crashed instance's rows sort last.
    .orderBy(desc(botConnections.expiresAt))
    .limit(1);
  return other?.id ?? null;
}

/** While a bot has a connection up, events none of its connections takes are dropped. */
export async function dropUntaken(db: Database) {
  const live = db.select({ botId: botConnections.botId }).from(botConnections).where(up());
  const taker = db
    .select({ id: botConnections.id })
    .from(botConnections)
    .where(and(eq(botConnections.botId, botDeliveries.botId), up(), takes(botDeliveries.type)));
  return db
    .delete(botDeliveries)
    .where(
      and(
        eq(botDeliveries.status, 'pending'),
        inArray(botDeliveries.botId, live),
        notExists(taker),
      ),
    )
    .returning({ id: botDeliveries.id, runId: botDeliveries.runId });
}
