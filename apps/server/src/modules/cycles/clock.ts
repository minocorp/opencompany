import { isNotNull } from 'drizzle-orm';
import { teams } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { EventLog } from '../../events/log.ts';
import type { Logger } from '../../lib/logger.ts';
import { syncCycles } from './model.ts';

const tickInterval = 60 * 60 * 1000;

export function createCycleClock(db: Database, events: EventLog, logger: Logger) {
  let timer: NodeJS.Timeout | undefined;

  async function tick(now = new Date()) {
    const scheduled = await db
      .select({ id: teams.id })
      .from(teams)
      .where(isNotNull(teams.cycleWeeks));
    for (const { id } of scheduled)
      await events.write(null, (tx, emit) => syncCycles(tx, emit, id, now));
  }

  function tickSafely() {
    tick().catch((error: unknown) => logger.warn({ err: error }, 'cycle update failed'));
  }

  return {
    tick,

    start() {
      timer = setInterval(tickSafely, tickInterval);
      timer.unref();
      tickSafely();
    },

    stop() {
      clearInterval(timer);
    },
  };
}
