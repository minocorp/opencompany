import { and, eq, isNull, lt } from 'drizzle-orm';
import { callParticipants, calls } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { EventLog } from '../../events/log.ts';
import type { Logger } from '../../lib/logger.ts';
import type { Media, MediaEvent } from './media.ts';
import { endCall, markJoined, markLeft } from './model.ts';

const tickInterval = 60 * 1000;
const startupGrace = 60 * 1000;

export function createCallKeeper(db: Database, events: EventLog, media: Media, logger: Logger) {
  let timer: NodeJS.Timeout | undefined;

  function apply(event: MediaEvent) {
    return events.write(null, (tx, emit) => {
      if (event.type === 'joined') return markJoined(tx, emit, event.callId, event.userId);
      if (event.type === 'left') return markLeft(tx, emit, event.callId, event.userId);
      return endCall(tx, emit, event.callId).then(() => {});
    });
  }

  async function reconcile(now = new Date()) {
    const active = await db
      .select({ id: calls.id })
      .from(calls)
      .where(
        and(isNull(calls.endedAt), lt(calls.startedAt, new Date(now.getTime() - startupGrace))),
      );
    const rooms = await media.inspect(active.map(({ id }) => id));
    for (const { id } of active) {
      const present = rooms.get(id);
      if (!present) {
        await apply({ type: 'finished', callId: id });
        continue;
      }
      const recorded = await db
        .select({ userId: callParticipants.userId })
        .from(callParticipants)
        .where(and(eq(callParticipants.callId, id), isNull(callParticipants.leftAt)));
      const recordedIds = new Set(recorded.map(({ userId }) => userId));
      for (const userId of present)
        if (!recordedIds.has(userId)) await apply({ type: 'joined', callId: id, userId });
      for (const userId of recordedIds)
        if (!present.includes(userId)) await apply({ type: 'left', callId: id, userId });
    }
  }

  function reconcileSafely() {
    reconcile().catch((error: unknown) => logger.warn({ err: error }, 'call reconcile failed'));
  }

  return {
    apply,
    reconcile,

    start() {
      timer = setInterval(reconcileSafely, tickInterval);
      timer.unref();
      reconcileSafely();
    },

    stop() {
      clearInterval(timer);
    },
  };
}

export type CallKeeper = ReturnType<typeof createCallKeeper>;
