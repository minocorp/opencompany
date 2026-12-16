import {
  and,
  count,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { bots, messages, runs } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { EventLog } from '../../events/log.ts';

export const endedStatuses = ['completed', 'failed', 'cancelled', 'stalled'] as const;

const goingStatuses = ['working', 'waiting'] as const;

const stalledAfter = 30 * 60_000;
const cancelGrace = 60_000;
const streamIdleAfter = 5 * 60_000;

export type RunAnchor = { channelId: string; threadId: string | null };

export async function announceRun(
  events: EventLog,
  actorId: string | null,
  run: { id: string; workspaceId: string; channelId: string },
) {
  await events.write(actorId, async (_tx, emit) =>
    emit(
      run.workspaceId,
      { type: 'run.updated', data: { runId: run.id } },
      { channelId: run.channelId },
    ),
  );
}

export async function startRun(
  db: Database,
  run: {
    botId: string;
    workspaceId: string;
    anchor: RunAnchor;
    requestedBy: string | null;
    title?: string | null;
  },
) {
  const [created] = await db
    .insert(runs)
    .values({
      botId: run.botId,
      workspaceId: run.workspaceId,
      channelId: run.anchor.channelId,
      threadId: run.anchor.threadId,
      requestedBy: run.requestedBy,
      title: run.title ?? null,
    })
    .returning({ id: runs.id });
  return created!.id;
}

export async function runLimitReached(db: Database, botId: string) {
  const [bot] = await db
    .select({ limit: bots.concurrentRuns })
    .from(bots)
    .where(eq(bots.userId, botId));
  if (bot?.limit == null) return false;
  const [active] = await db
    .select({ total: count() })
    .from(runs)
    .where(and(eq(runs.botId, botId), isNull(runs.endedAt)));
  return (active?.total ?? 0) >= bot.limit;
}

export async function finishRun(db: Database, runId: string, status: 'completed' | 'failed') {
  const [ended] = await db
    .update(runs)
    .set({ status, endedAt: new Date() })
    .where(
      and(
        eq(runs.id, runId),
        eq(runs.detached, false),
        notInArray(runs.status, [...endedStatuses]),
      ),
    )
    .returning({ id: runs.id, workspaceId: runs.workspaceId, channelId: runs.channelId });
  return ended ?? null;
}

export async function touchRuns(db: Database, runIds: string[]) {
  if (runIds.length === 0) return;
  await db
    .update(runs)
    .set({ lastActiveAt: new Date() })
    .where(and(inArray(runs.id, runIds), isNull(runs.endedAt)));
}

export async function stallRuns(db: Database) {
  return db
    .update(runs)
    .set({ status: 'stalled', endedAt: new Date() })
    .where(
      and(eq(runs.status, 'working'), lt(runs.lastActiveAt, new Date(Date.now() - stalledAfter))),
    )
    .returning({ id: runs.id, workspaceId: runs.workspaceId, channelId: runs.channelId });
}

export async function abandonCancelled(db: Database) {
  return db
    .update(runs)
    .set({ status: 'cancelled', endedAt: new Date() })
    .where(
      and(
        inArray(runs.status, [...goingStatuses]),
        lt(runs.cancelRequestedAt, new Date(Date.now() - cancelGrace)),
      ),
    )
    .returning({ id: runs.id });
}

export async function interruptStreams(db: Database) {
  return db
    .update(messages)
    .set({ streaming: false, interrupted: true, streamedAt: null })
    .where(
      and(
        eq(messages.streaming, true),
        or(
          lt(messages.streamedAt, new Date(Date.now() - streamIdleAfter)),
          exists(
            db
              .select({ id: runs.id })
              .from(runs)
              .where(and(eq(runs.id, messages.runId), isNotNull(runs.endedAt))),
          ),
        ),
      ),
    )
    .returning({ id: messages.id, channelId: messages.channelId });
}

export async function expireWaits(db: Database) {
  return db
    .update(runs)
    .set({ status: 'working', waitingUntil: null, lastActiveAt: new Date() })
    .where(and(eq(runs.status, 'waiting'), lt(runs.waitingUntil, sql`now()`)))
    .returning({ id: runs.id, botId: runs.botId, workspaceId: runs.workspaceId });
}
