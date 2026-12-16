import { and, eq, inArray, sql } from 'drizzle-orm';
import { bots, botUsage } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { today } from '../lib/dates.ts';

type Counted = 'apiCalls' | 'events';

type Counts = Record<Counted, number>;

type Bucket = { tokens: number; refilledAt: number };

const burst = 100;
const perSecond = 20;

export function createMeter(db: Database) {
  const pending = new Map<string, Counts>();
  const known = new Map<string, number>();
  const buckets = new Map<string, Bucket>();

  const keyOf = (botId: string, day: string) => `${botId}|${day}`;

  function add(key: string, counts: Partial<Counts>) {
    const entry = pending.get(key) ?? { apiCalls: 0, events: 0 };
    entry.apiCalls += counts.apiCalls ?? 0;
    entry.events += counts.events ?? 0;
    pending.set(key, entry);
  }

  function count(botId: string, counted: Counted, amount = 1) {
    const key = keyOf(botId, today());
    add(key, { [counted]: amount });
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

  async function write(entries: [string, Counts][]) {
    const rows = entries.map(([key, counts]) => {
      const [botId, day] = key.split('|') as [string, string];
      return { botId, day, ...counts };
    });
    if (rows.length === 0) return;
    const existing = await db
      .select({ id: bots.userId })
      .from(bots)
      .where(inArray(bots.userId, [...new Set(rows.map(({ botId }) => botId))]));
    const kept = new Set(existing.map(({ id }) => id));
    const values = rows.filter(({ botId }) => kept.has(botId));
    if (values.length === 0) return;
    await db
      .insert(botUsage)
      .values(values)
      .onConflictDoUpdate({
        target: [botUsage.botId, botUsage.day],
        set: {
          apiCalls: sql`${botUsage.apiCalls} + excluded.api_calls`,
          events: sql`${botUsage.events} + excluded.events`,
        },
      });
  }

  async function flush() {
    const entries = [...pending];
    pending.clear();
    const day = today();
    for (const key of known.keys()) if (!key.endsWith(day)) known.delete(key);
    try {
      await write(entries);
    } catch (error) {
      for (const [key, counts] of entries) add(key, counts);
      throw error;
    }
  }

  return { count, apiCallsToday, throttle, flush };
}
