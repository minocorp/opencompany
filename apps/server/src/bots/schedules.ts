import { and, asc, eq, isNotNull, lte } from 'drizzle-orm';
import { Cron } from 'croner';
import { schedules } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import * as queue from './queue.ts';

const batchSize = 100;

export function cronOf(pattern: string, timeZone: string) {
  return new Cron(pattern, { timezone: timeZone, mode: '5-part', paused: true });
}

export function nextRunOf(
  schedule: { cron: string | null; timeZone: string },
  after: Date,
): Date | null {
  if (!schedule.cron) return null;
  return cronOf(schedule.cron, schedule.timeZone).nextRun(after);
}

export async function fireDueSchedules(db: Database, now = new Date()) {
  return db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(schedules)
      .where(and(isNotNull(schedules.nextRunAt), lte(schedules.nextRunAt, now)))
      .orderBy(asc(schedules.nextRunAt))
      .limit(batchSize)
      .for('update', { skipLocked: true });
    for (const schedule of due)
      await tx
        .update(schedules)
        .set({ nextRunAt: nextRunOf(schedule, now), lastRunAt: now })
        .where(eq(schedules.id, schedule.id));
    await queue.enqueue(
      tx,
      due.map((schedule) => ({
        botId: schedule.botId,
        type: 'schedule.fired',
        data: {
          scheduleId: schedule.id,
          name: schedule.name,
          payload: schedule.payload,
          scheduledFor: schedule.nextRunAt!.toISOString(),
        },
        actorId: null,
      })),
    );
    return [...new Set(due.map(({ botId }) => botId))];
  });
}
