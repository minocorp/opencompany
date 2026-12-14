import { and, eq, sql } from 'drizzle-orm';
import { botUsage } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

type Counted = 'apiCalls' | 'events';

type Bucket = { tokens: number; refilledAt: number };

const burst = 100;
const perSecond = 20;

export const today = (now = new Date()) => now.toISOString().slice(0, 10);

export function secondsUntilTomorrow(now = new Date()) {
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.ceil((tomorrow - now.getTime()) / 1000);
}

export function createUsage(db: Database) {
  const pending = new Map<string, Record<Counted, number>>();
  const known = new Map<string, number>();
  const buckets = new Map<string, Bucket>();

  const keyOf = (botId: string, day: string) => `${botId}|${day}`;

  function count(botId: string, counted: Counted, amount = 1) {
    const key = keyOf(botId, today());
    const entry = pending.get(key) ?? { apiCalls: 0, events: 0 };
    entry[counted] += amount;
    pending.set(key, entry);
    if (counted === 'apiCalls' && known.has(key)) known.set(key, known.get(key)! + amount);
  }

  async function apiCallsToday(botId: string) {
    const day = today();
    const key = keyOf(botId, day);
    if (!known.has(key)) {
      const [row] = await db
        .select({ apiCalls: botUsage.apiCalls })
        .from(botUsage)
        .where(and(eq(botUsage.botId, botId), eq(botUsage.day, day)));
      known.set(key, (row?.apiCalls ?? 0) + (pending.get(key)?.apiCalls ?? 0));
    }
    return known.get(key)!;
  }

  function throttle(botId: string, now = Date.now()) {
    const bucket = buckets.get(botId) ?? { tokens: burst, refilledAt: now };
    bucket.tokens = Math.min(burst, bucket.tokens + ((now - bucket.refilledAt) / 1000) * perSecond);
    bucket.refilledAt = now;
    buckets.set(botId, bucket);
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return null;
    }
    return Math.ceil((1 - bucket.tokens) / perSecond);
  }

  async function flush() {
    const entries = [...pending];
    pending.clear();
    const day = today();
    for (const key of known.keys()) if (!key.endsWith(day)) known.delete(key);
    for (const [key, counts] of entries) {
      const [botId, entryDay] = key.split('|') as [string, string];
      await db
        .insert(botUsage)
        .values({ botId, day: entryDay, ...counts })
        .onConflictDoUpdate({
          target: [botUsage.botId, botUsage.day],
          set: {
            apiCalls: sql`${botUsage.apiCalls} + ${counts.apiCalls}`,
            events: sql`${botUsage.events} + ${counts.events}`,
          },
        });
    }
  }

  return { count, apiCallsToday, throttle, flush };
}
