import { and, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { botUsage, callParticipants, runs } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { today } from '../../bots/usage.ts';

export const DailyUsage = z.object({
  day: z.string(),
  apiCalls: z.number().int(),
  events: z.number().int(),
  runs: z.number().int(),
  runSeconds: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  costUsd: z.number(),
  voiceSeconds: z.number().int(),
});

export type DailyUsage = z.infer<typeof DailyUsage>;

const dayOf = (column: unknown) => sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD')`;

export async function usageOf(db: Database, botId: string, days: number) {
  const since = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000);
  since.setUTCHours(0, 0, 0, 0);
  const counted = await db
    .select({ day: botUsage.day, apiCalls: botUsage.apiCalls, events: botUsage.events })
    .from(botUsage)
    .where(and(eq(botUsage.botId, botId), gte(botUsage.day, since.toISOString().slice(0, 10))));
  const runDay = dayOf(runs.startedAt);
  const ran = await db
    .select({
      day: runDay,
      runs: sql<number>`count(*)::int`,
      runSeconds: sql<number>`coalesce(sum(extract(epoch from coalesce(${runs.endedAt}, now()) - ${runs.startedAt})), 0)::int`,
      inputTokens: sql<number>`coalesce(sum((${runs.usage}->>'inputTokens')::bigint), 0)::bigint`,
      outputTokens: sql<number>`coalesce(sum((${runs.usage}->>'outputTokens')::bigint), 0)::bigint`,
      costUsd: sql<number>`coalesce(sum((${runs.usage}->>'costUsd')::numeric), 0)::float8`,
    })
    .from(runs)
    .where(and(eq(runs.botId, botId), gte(runs.startedAt, since)))
    .groupBy(runDay);
  const callDay = dayOf(callParticipants.joinedAt);
  const spoke = await db
    .select({
      day: callDay,
      voiceSeconds: sql<number>`coalesce(sum(extract(epoch from coalesce(${callParticipants.leftAt}, now()) - ${callParticipants.joinedAt})), 0)::int`,
    })
    .from(callParticipants)
    .where(and(eq(callParticipants.userId, botId), gte(callParticipants.joinedAt, since)))
    .groupBy(callDay);

  const byDay = new Map<string, DailyUsage>();
  const entry = (day: string) => {
    const existing = byDay.get(day);
    if (existing) return existing;
    const created: DailyUsage = {
      day,
      apiCalls: 0,
      events: 0,
      runs: 0,
      runSeconds: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      voiceSeconds: 0,
    };
    byDay.set(day, created);
    return created;
  };
  for (let offset = 0; offset < days; offset++)
    entry(today(new Date(since.getTime() + offset * 24 * 60 * 60 * 1000)));
  for (const row of counted)
    Object.assign(entry(row.day), { apiCalls: row.apiCalls, events: row.events });
  for (const row of ran)
    Object.assign(entry(row.day), {
      runs: row.runs,
      runSeconds: row.runSeconds,
      inputTokens: Number(row.inputTokens),
      outputTokens: Number(row.outputTokens),
      costUsd: row.costUsd,
    });
  for (const row of spoke) entry(row.day).voiceSeconds = row.voiceSeconds;
  return [...byDay.values()].sort((left, right) => left.day.localeCompare(right.day));
}

export async function voiceSecondsToday(db: Database, botId: string) {
  const [first] = await usageOf(db, botId, 1);
  return first?.voiceSeconds ?? 0;
}
