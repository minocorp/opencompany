import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  bots,
  callBots,
  callParticipants,
  callTranscripts,
  calls,
  users,
  workspaces,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { EventLog } from '../../events/log.ts';
import type { Logger } from '../../lib/logger.ts';
import type { Media, MediaEvent } from './media.ts';
import { voiceSecondsToday } from '../bots/usage.ts';
import { endCall, markJoined, markLeft } from './model.ts';

const tickInterval = 60 * 1000;
const startupGrace = 60 * 1000;
const botsAloneFor = 60 * 1000;
const botCallLimit = 4 * 60 * 60 * 1000;

export function createCallKeeper(db: Database, events: EventLog, media: Media, logger: Logger) {
  let timer: NodeJS.Timeout | undefined;
  const botsAloneSince = new Map<string, number>();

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
      await keepBotsInCheck(id, present, now);
    }
    for (const callId of botsAloneSince.keys())
      if (!active.some(({ id }) => id === callId)) botsAloneSince.delete(callId);
    await purgeTranscripts();
  }

  async function keepBotsInCheck(callId: string, present: string[], now: Date) {
    if (present.length === 0) return;
    const presentBots = await db
      .select({
        botId: users.id,
        joinedAt: callParticipants.joinedAt,
        voiceMinutesPerDay: bots.voiceMinutesPerDay,
      })
      .from(users)
      .innerJoin(bots, eq(bots.userId, users.id))
      .leftJoin(
        callParticipants,
        and(eq(callParticipants.callId, callId), eq(callParticipants.userId, users.id)),
      )
      .where(inArray(users.id, present));
    if (presentBots.length === present.length) {
      const since = botsAloneSince.get(callId) ?? now.getTime();
      botsAloneSince.set(callId, since);
      if (now.getTime() - since >= botsAloneFor) {
        await media.close(callId);
        await apply({ type: 'finished', callId });
        botsAloneSince.delete(callId);
        return;
      }
    } else botsAloneSince.delete(callId);
    for (const bot of presentBots) {
      const overstayed =
        bot.joinedAt !== null && now.getTime() - bot.joinedAt.getTime() >= botCallLimit;
      const outOfMinutes =
        bot.voiceMinutesPerDay !== null &&
        (await voiceSecondsToday(db, bot.botId)) >= bot.voiceMinutesPerDay * 60;
      if (!overstayed && !outOfMinutes) continue;
      if (overstayed)
        await db
          .update(callBots)
          .set({ removedAt: now })
          .where(and(eq(callBots.callId, callId), eq(callBots.botId, bot.botId)));
      await media.remove(callId, bot.botId);
      await apply({ type: 'left', callId, userId: bot.botId });
    }
  }

  async function purgeTranscripts() {
    await db.delete(callTranscripts).where(
      sql`${callTranscripts.callId} in (
          select ${calls.id} from ${calls}
          join ${workspaces} on ${workspaces.id} = ${calls.workspaceId}
          where ${workspaces.transcriptRetentionDays} is not null
            and ${calls.endedAt} < now() - make_interval(days => ${workspaces.transcriptRetentionDays})
        )`,
    );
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
