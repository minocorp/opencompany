import { randomUUID } from 'node:crypto';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { botDeliveries, bots, runs, users, type JsonObject } from '@opencompany/db/schema';
import type { EventFrame } from '@opencompany/protocol/gateway';
import { runLimitReached, startRun } from '../modules/runs/model.ts';
import { hydrateAddressed, people } from './payloads.ts';
import * as queue from './queue.ts';
import { send, type Shared } from './shared.ts';

const runLimitDelay = 15_000;
const webhookTimeout = 10_000;
const runnable = new Set(['message.created', 'issue.assigned', 'document.mentioned']);

export async function eventFrame(
  { db, usage }: Pick<Shared, 'db' | 'usage'>,
  botId: string,
  event: {
    id: string;
    seq: number | null;
    type: string;
    createdAt: Date;
    actorId: string | null;
    runId: string | null;
    data: JsonObject;
  },
): Promise<EventFrame> {
  const actors = await people(db, [event.actorId]);
  usage.count(botId, 'events');
  return {
    op: 'event',
    id: event.id,
    seq: event.seq,
    type: event.type,
    createdAt: event.createdAt.toISOString(),
    actor: event.actorId ? (actors.get(event.actorId) ?? null) : null,
    run: event.runId ? { id: event.runId } : null,
    data: event.data,
  };
}

export type Delivery = ReturnType<typeof createDelivery>;

export function createDelivery(shared: Shared) {
  const { db, logger, track, localConnections, isOnline, webhookOf, postSigned, announce, endRun } =
    shared;
  const pumping = new Map<string, Promise<void>>();

  async function toFrame(delivery: queue.Claimed): Promise<EventFrame | 'skip' | 'later'> {
    const hydrated = await hydrateAddressed(db, delivery.botId, delivery.type, delivery.data);
    if (!hydrated) return 'skip';
    let runId = delivery.runId;
    if (!runId && hydrated.channelId && runnable.has(delivery.type)) {
      if (await runLimitReached(db, delivery.botId)) return 'later';
      const [workspace] = await db
        .select({ workspaceId: bots.workspaceId })
        .from(bots)
        .where(eq(bots.userId, delivery.botId));
      if (!workspace) return 'skip';
      runId = await startRun(db, {
        botId: delivery.botId,
        workspaceId: workspace.workspaceId,
        anchor: { channelId: hydrated.channelId, threadId: hydrated.threadId },
        requestedBy: await requesterOf(delivery.actorId, hydrated.channelId, hydrated.threadId),
      });
      await db.update(botDeliveries).set({ runId }).where(eq(botDeliveries.id, delivery.id));
      await announce(runId);
    }
    return eventFrame(shared, delivery.botId, {
      id: delivery.id,
      seq: null,
      type: delivery.type,
      createdAt: delivery.createdAt,
      actorId: delivery.actorId,
      runId,
      data: hydrated.data,
    });
  }

  async function setAside(frame: 'skip' | 'later', deliveryId: string, holder: string) {
    if (frame === 'later') await queue.postpone(db, deliveryId, holder, runLimitDelay);
    else await queue.complete(db, deliveryId, holder);
  }

  async function requesterOf(actorId: string | null, channelId: string, threadId: string | null) {
    if (!actorId) return null;
    const [actor] = await db.select({ kind: users.kind }).from(users).where(eq(users.id, actorId));
    if (actor?.kind !== 'bot') return actorId;
    const [inherited] = await db
      .select({ requestedBy: runs.requestedBy })
      .from(runs)
      .where(
        and(
          eq(runs.botId, actorId),
          eq(runs.channelId, channelId),
          threadId ? eq(runs.threadId, threadId) : isNull(runs.threadId),
        ),
      )
      .orderBy(sql`${runs.startedAt} desc`)
      .limit(1);
    return inherited?.requestedBy ?? null;
  }

  function kick(botId: string) {
    if (shared.stopped) return;
    if (pumping.has(botId)) return;
    const work = pump(botId).finally(() => pumping.delete(botId));
    pumping.set(botId, work);
    void track(work);
  }

  async function claimFor(botId: string) {
    const ready = localConnections(botId)
      .map((connection) => ({
        connection,
        room: connection.maxInFlight - connection.inFlight.size,
      }))
      .filter(({ room }) => room > 0)
      .sort((left, right) => right.room - left.room);
    for (const { connection, room } of ready) {
      const claimed = await queue.claim(db, botId, connection.id, room, connection.types);
      if (claimed.length > 0) return { connection, claimed };
    }
    return null;
  }

  async function pump(botId: string) {
    try {
      for (;;) {
        const next = await claimFor(botId);
        if (!next) return;
        const { connection, claimed } = next;
        for (const delivery of claimed) {
          if (!localConnections(botId).includes(connection)) {
            await queue.release(db, connection.id);
            return;
          }
          const frame = await toFrame(delivery);
          if (typeof frame === 'string') {
            await setAside(frame, delivery.id, connection.id);
            continue;
          }
          connection.inFlight.set(delivery.id, { kind: 'delivery', runId: frame.run?.id ?? null });
          send(connection, frame);
        }
      }
    } catch (error) {
      logger.error({ err: error, botId }, 'bot delivery failed');
    }
  }

  async function deliverWebhooks() {
    const due = await db
      .selectDistinct({ botId: botDeliveries.botId })
      .from(botDeliveries)
      .innerJoin(bots, eq(bots.userId, botDeliveries.botId))
      .where(
        and(
          eq(botDeliveries.status, 'pending'),
          sql`${botDeliveries.availableAt} <= now()`,
          isNotNull(bots.webhookUrl),
        ),
      )
      .limit(50);
    for (const { botId } of due) {
      if (await isOnline(botId)) continue;
      const target = await webhookOf(botId);
      if (!target) continue;
      const holder = `webhook:${randomUUID()}`;
      for (const delivery of await queue.claim(db, botId, holder, 10)) {
        if (!(await queue.extend(db, delivery.id, holder))) continue;
        const frame = await toFrame(delivery);
        if (typeof frame === 'string') {
          await setAside(frame, delivery.id, holder);
          continue;
        }
        try {
          const response = await postSigned(target, frame, webhookTimeout);
          if (response.ok) {
            await queue.complete(db, delivery.id, holder);
            await endRun(frame.run?.id ?? null, 'completed');
          } else {
            await failed(
              await queue.fail(db, delivery.id, holder, `status ${response.status}`, true),
            );
          }
        } catch (error) {
          await failed(
            await queue.fail(
              db,
              delivery.id,
              holder,
              error instanceof Error ? error.message : 'failed',
              true,
            ),
          );
        }
      }
    }
  }

  async function failed(rows: { id: string; runId: string | null }[] | null) {
    for (const row of rows ?? []) await endRun(row.runId, 'failed');
  }

  return { kick, deliverWebhooks, failed };
}
