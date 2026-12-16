import { and, asc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { botDeliveries, type JsonObject } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

export type Enqueued = {
  botId: string;
  type: string;
  data: JsonObject;
  actorId: string | null;
  priority?: boolean;
};

export type Claimed = typeof botDeliveries.$inferSelect;

export const botsChannel = 'opencompany_bots';

const leaseDuration = 60_000;
const maxAttempts = 5;
const lifetime = 24 * 3600_000;
const failedKeptFor = 7 * 24 * 3600_000;
const backoff = [5, 30, 120, 600].map((seconds) => seconds * 1000);

export async function enqueue(db: Database, items: Enqueued[]) {
  if (items.length === 0) return [];
  const created = await db
    .insert(botDeliveries)
    .values(items.map((item) => ({ ...item, priority: item.priority ?? false })))
    .returning({ id: botDeliveries.id, botId: botDeliveries.botId });
  for (const botId of new Set(created.map(({ botId }) => botId)))
    await db.execute(
      sql`select pg_notify(${botsChannel}, ${JSON.stringify({ kind: 'deliveries', botId })})`,
    );
  return created;
}

export async function claim(
  db: Database,
  botId: string,
  holder: string,
  limit: number,
  types: ReadonlySet<string> | null = null,
) {
  if (limit <= 0) return [];
  const due = db
    .select({ id: botDeliveries.id })
    .from(botDeliveries)
    .where(
      and(
        eq(botDeliveries.botId, botId),
        eq(botDeliveries.status, 'pending'),
        types ? inArray(botDeliveries.type, [...types]) : undefined,
        sql`${botDeliveries.availableAt} <= now()`,
        sql`${botDeliveries.createdAt} > now() - interval '24 hours'`,
      ),
    )
    .orderBy(sql`${botDeliveries.priority} desc`, asc(botDeliveries.availableAt))
    .limit(limit)
    .for('update', { skipLocked: true });
  return db
    .update(botDeliveries)
    .set({
      status: 'leased',
      leaseHolder: holder,
      leaseExpiresAt: new Date(Date.now() + leaseDuration),
      attempts: sql`${botDeliveries.attempts} + 1`,
    })
    .where(inArray(botDeliveries.id, due))
    .returning();
}

export async function complete(db: Database, id: string, holder: string) {
  const [done] = await db
    .delete(botDeliveries)
    .where(and(eq(botDeliveries.id, id), eq(botDeliveries.leaseHolder, holder)))
    .returning({ id: botDeliveries.id, runId: botDeliveries.runId });
  return done ?? null;
}

export async function extend(db: Database, id: string, holder: string) {
  const [extended] = await db
    .update(botDeliveries)
    .set({ leaseExpiresAt: new Date(Date.now() + leaseDuration) })
    .where(and(eq(botDeliveries.id, id), eq(botDeliveries.leaseHolder, holder)))
    .returning({ runId: botDeliveries.runId });
  return extended ?? null;
}

export async function fail(
  db: Database,
  id: string,
  holder: string,
  failure: string,
  retry: boolean,
) {
  const [row] = await db
    .select({ attempts: botDeliveries.attempts })
    .from(botDeliveries)
    .where(and(eq(botDeliveries.id, id), eq(botDeliveries.leaseHolder, holder)));
  if (!row) return null;
  return settle(db, [id], failure, retry ? row.attempts : maxAttempts);
}

export async function postpone(db: Database, id: string, holder: string, delay: number) {
  await db
    .update(botDeliveries)
    .set({
      status: 'pending',
      leaseHolder: null,
      leaseExpiresAt: null,
      attempts: sql`${botDeliveries.attempts} - 1`,
      availableAt: new Date(Date.now() + delay),
    })
    .where(and(eq(botDeliveries.id, id), eq(botDeliveries.leaseHolder, holder)));
}

export async function release(db: Database, holder: string) {
  const leased = await db
    .select({ id: botDeliveries.id })
    .from(botDeliveries)
    .where(and(eq(botDeliveries.status, 'leased'), eq(botDeliveries.leaseHolder, holder)));
  if (leased.length === 0) return [];
  return db
    .update(botDeliveries)
    .set({ status: 'pending', leaseHolder: null, leaseExpiresAt: null })
    .where(
      inArray(
        botDeliveries.id,
        leased.map(({ id }) => id),
      ),
    )
    .returning({ botId: botDeliveries.botId });
}

export async function sweep(db: Database) {
  const lapsed = await db
    .select({ id: botDeliveries.id, attempts: botDeliveries.attempts })
    .from(botDeliveries)
    .where(and(eq(botDeliveries.status, 'leased'), lt(botDeliveries.leaseExpiresAt, new Date())));
  const failed = [];
  for (const delivery of lapsed)
    failed.push(...(await settle(db, [delivery.id], 'Lease expired', delivery.attempts)));
  const expired = await db
    .update(botDeliveries)
    .set({ status: 'failed', failure: 'Expired before the bot handled it' })
    .where(
      and(
        eq(botDeliveries.status, 'pending'),
        lt(botDeliveries.createdAt, new Date(Date.now() - lifetime)),
      ),
    )
    .returning({ id: botDeliveries.id, runId: botDeliveries.runId });
  await db
    .delete(botDeliveries)
    .where(
      and(
        eq(botDeliveries.status, 'failed'),
        lt(botDeliveries.createdAt, new Date(Date.now() - failedKeptFor)),
      ),
    );
  return [...failed, ...expired];
}

async function settle(db: Database, ids: string[], failure: string, attempts: number) {
  if (attempts >= maxAttempts)
    return db
      .update(botDeliveries)
      .set({ status: 'failed', failure, leaseHolder: null, leaseExpiresAt: null })
      .where(inArray(botDeliveries.id, ids))
      .returning({ id: botDeliveries.id, runId: botDeliveries.runId });
  await db
    .update(botDeliveries)
    .set({
      status: 'pending',
      failure,
      leaseHolder: null,
      leaseExpiresAt: null,
      availableAt: new Date(Date.now() + (backoff[attempts - 1] ?? backoff.at(-1)!)),
    })
    .where(inArray(botDeliveries.id, ids));
  return [];
}

export async function retry(db: Database, botId: string, id: string) {
  const [row] = await db
    .update(botDeliveries)
    .set({ status: 'pending', attempts: 0, failure: null, availableAt: new Date() })
    .where(
      and(
        eq(botDeliveries.id, id),
        eq(botDeliveries.botId, botId),
        eq(botDeliveries.status, 'failed'),
      ),
    )
    .returning({ id: botDeliveries.id });
  return Boolean(row);
}

export async function discard(db: Database, botId: string, id: string) {
  const deleted = await db
    .delete(botDeliveries)
    .where(
      and(
        eq(botDeliveries.id, id),
        eq(botDeliveries.botId, botId),
        or(eq(botDeliveries.status, 'failed'), eq(botDeliveries.status, 'pending')),
      ),
    )
    .returning({ id: botDeliveries.id });
  return deleted.length > 0;
}
