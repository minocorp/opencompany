import { and, asc, eq, gt, isNull, lt, max, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  botCursors,
  botManifests,
  bots,
  channelMembers,
  eventSequences,
  issues,
  events as eventLog,
  type JsonObject,
} from '@opencompany/db/schema';
import { audit } from '../audit.ts';
import { Subscription } from '../modules/bots/manifest.ts';
import { eventFrame } from './delivery.ts';
import { hydrateObserved } from './payloads.ts';
import * as registry from './registry.ts';
import { send, type Connection, type Shared } from './shared.ts';

const observedLease = 30_000;
const handOverFor = 5_000;

const Subscriptions = z.object({ subscriptions: z.array(Subscription).default([]) });

type Row = typeof eventLog.$inferSelect;

const workspaceHead = (botId: string) =>
  sql`coalesce((select ${eventSequences.lastSeq} from ${eventSequences} where ${eventSequences.workspaceId} = (select ${bots.workspaceId} from ${bots} where ${bots.userId} = ${botId})), 0)`;

const ownLease = (connection: Connection) =>
  and(eq(botCursors.botId, connection.botId), eq(botCursors.leaseHolder, connection.id));

export type Observer = ReturnType<typeof createObserver>;

export function createObserver(shared: Shared) {
  const { db, logger, broker, connections, localConnections, observers, observedAcks, notice } =
    shared;
  const missedWakes = new Set<string>();

  const isOpen = (connection: Connection) =>
    !shared.stopped && Boolean(connections.get(connection.botId)?.has(connection));

  async function standBy(connection: Connection) {
    if (missedWakes.delete(connection.id) || !isOpen(connection)) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, observedLease / 3);
      observers.set(connection.id, () => {
        clearTimeout(timer);
        resolve();
      });
    });
    observers.delete(connection.id);
  }

  /** Wakes this instance's connections of the bot to try for its cursor and read new subscriptions. */
  function wake(botId: string) {
    for (const connection of localConnections(botId)) {
      const waiter = observers.get(connection.id);
      if (waiter) waiter();
      else missedWakes.add(connection.id);
    }
  }

  function wakeEverywhere(botId: string) {
    wake(botId);
    void notice({ kind: 'observe', botId });
  }

  async function subscriptionsOf(botId: string): Promise<Subscription[]> {
    const [row] = await db
      .select({ manifest: botManifests.manifest })
      .from(bots)
      .innerJoin(botManifests, eq(botManifests.id, bots.manifestId))
      .where(eq(bots.userId, botId));
    return row ? Subscriptions.parse(row.manifest).subscriptions : [];
  }

  async function startCursor(botId: string) {
    if ((await subscriptionsOf(botId)).length === 0) return;
    await db
      .insert(botCursors)
      .values({ botId, seq: workspaceHead(botId) })
      .onConflictDoNothing({ target: botCursors.botId });
  }

  /**
   * After a manifest is approved, live connections follow its subscriptions from now on. Without
   * subscriptions the cursor goes, so subscribing again starts at the head.
   */
  async function subscriptionsChanged(botId: string) {
    if ((await subscriptionsOf(botId)).length === 0)
      await db.delete(botCursors).where(eq(botCursors.botId, botId));
    else await startCursor(botId);
    wakeEverywhere(botId);
  }

  async function acquireCursor(botId: string, holder: string) {
    const [lease] = await db
      .insert(botCursors)
      .values({
        botId,
        seq: workspaceHead(botId),
        leaseHolder: holder,
        leaseExpiresAt: new Date(Date.now() + observedLease),
      })
      .onConflictDoUpdate({
        target: botCursors.botId,
        set: { leaseHolder: holder, leaseExpiresAt: new Date(Date.now() + observedLease) },
        setWhere: or(
          isNull(botCursors.leaseHolder),
          eq(botCursors.leaseHolder, holder),
          lt(botCursors.leaseExpiresAt, new Date()),
        )!,
      })
      .returning({ seq: botCursors.seq });
    return lease ?? null;
  }

  async function renewCursor(connection: Connection) {
    const renewed = await db
      .update(botCursors)
      .set({ leaseExpiresAt: new Date(Date.now() + observedLease) })
      .where(ownLease(connection))
      .returning({ botId: botCursors.botId });
    return renewed.length > 0;
  }

  /**
   * Gives up the cursor, or hands it to the connection that takes the next event. That connection
   * takes a full lease when it wakes; if it never does, the handover lapses after a few seconds.
   */
  async function releaseCursor(connection: Connection, to: string | null = null) {
    const released = await db
      .update(botCursors)
      .set({ leaseHolder: to, leaseExpiresAt: to ? new Date(Date.now() + handOverFor) : null })
      .where(ownLease(connection))
      .returning({ botId: botCursors.botId });
    if (released.length > 0) wakeEverywhere(connection.botId);
  }

  /** A bot that was away for long skips what is over a week old and gets everything newer. */
  async function skipStale(connection: Connection, seq: number) {
    const [next] = await db
      .select({ stale: sql<boolean>`${eventLog.createdAt} < now() - interval '7 days'` })
      .from(eventLog)
      .where(and(eq(eventLog.workspaceId, connection.workspaceId), gt(eventLog.seq, seq)))
      .orderBy(asc(eventLog.seq))
      .limit(1);
    if (!next?.stale) return seq;
    const [stale] = await db
      .select({ seq: max(eventLog.seq) })
      .from(eventLog)
      .where(
        and(
          eq(eventLog.workspaceId, connection.workspaceId),
          gt(eventLog.seq, seq),
          lt(eventLog.createdAt, sql`now() - interval '7 days'`),
        ),
      );
    const skippedTo = stale?.seq ?? null;
    if (skippedTo === null) return seq;
    await db
      .update(botCursors)
      .set({ seq: skippedTo, updatedAt: new Date() })
      .where(ownLease(connection));
    await audit(db, {
      workspaceId: connection.workspaceId,
      actorId: null,
      botId: connection.botId,
      action: 'bots.eventsSkipped',
      target: { fromSeq: seq, toSeq: skippedTo },
    });
    logger.warn(
      { botId: connection.botId, fromSeq: seq, toSeq: skippedTo },
      'bot cursor skipped events over a week old',
    );
    return skippedTo;
  }

  /** Runs while the connection is open, following the bot's events whenever it holds the cursor. */
  async function observe(connection: Connection) {
    while (isOpen(connection)) {
      try {
        if ((await subscriptionsOf(connection.botId)).length > 0) {
          const lease = await acquireCursor(connection.botId, connection.id);
          if (lease) await follow(connection, lease.seq);
        }
      } catch (error) {
        logger.warn({ err: error, botId: connection.botId }, 'bot observer failed');
      }
      await standBy(connection);
    }
    missedWakes.delete(connection.id);
    await releaseCursor(connection);
  }

  /** Another connection of the bot that takes this event when this one filters it out. */
  async function takerOf(connection: Connection, subscriptions: Subscription[], row: Row) {
    if (!connection.types || connection.types.has(row.type) || row.actorId === connection.botId)
      return null;
    if (!(await matches(connection.botId, subscriptions, row))) return null;
    const local = localConnections(connection.botId).find(
      (other) => other !== connection && (!other.types || other.types.has(row.type)),
    );
    return local?.id ?? (await registry.takerOf(db, connection, row.type));
  }

  async function stillUp(connection: Connection, id: string) {
    const local = localConnections(connection.botId).find((other) => other.id === id);
    return local ? isOpen(local) : registry.isUp(db, id);
  }

  async function follow(connection: Connection, seq: number) {
    connection.observing = isOpen(connection);
    let scanned = await skipStale(connection, seq);
    const sent: number[] = [];
    let advancing = true;
    let handTo: string | null = null;
    let wake: (() => void) | undefined;
    const stopWatching = broker.watch(connection.workspaceId, {
      advance() {
        advancing = true;
        wake?.();
      },
      close() {
        connection.observing = false;
        wake?.();
      },
    });
    observers.set(connection.id, () => wake?.());
    const renew = setInterval(() => {
      renewCursor(connection).then(
        (held) => {
          if (!held) connection.observing = false;
        },
        (error: unknown) =>
          logger.warn({ err: error, botId: connection.botId }, 'bot cursor renewal failed'),
      );
    }, observedLease / 3);
    const save = async () => {
      const cursor = sent.length > 0 ? sent[0]! - 1 : scanned;
      await db
        .update(botCursors)
        .set({ seq: cursor, updatedAt: new Date() })
        .where(ownLease(connection));
    };
    const acked = (seq: number) => {
      const index = sent.indexOf(seq);
      if (index >= 0) sent.splice(index, 1);
      save().catch((error: unknown) =>
        logger.warn({ err: error, botId: connection.botId }, 'bot cursor save failed'),
      );
      wake?.();
    };
    observedAcks.set(connection.id, acked);
    try {
      while (connection.observing && !shared.stopped) {
        if (handTo && sent.length === 0) {
          if (await stillUp(connection, handTo)) {
            await save();
            break;
          }
          handTo = null;
          advancing = true;
        }
        if (handTo || !advancing || connection.inFlight.size >= connection.maxInFlight) {
          await new Promise<void>((resolve) => (wake = resolve));
          wake = undefined;
          continue;
        }
        advancing = false;
        const subscriptions = await subscriptionsOf(connection.botId);
        if (subscriptions.length === 0) break;
        const room = connection.maxInFlight - connection.inFlight.size;
        const rows = await db
          .select()
          .from(eventLog)
          .where(
            and(
              eq(eventLog.workspaceId, connection.workspaceId),
              gt(eventLog.seq, scanned),
              isNull(eventLog.recipientId),
            ),
          )
          .orderBy(asc(eventLog.seq))
          .limit(Math.max(room, 1) * 4);
        if (rows.length > 0) advancing = true;
        for (const row of rows) {
          if (connection.inFlight.size >= connection.maxInFlight) {
            advancing = true;
            break;
          }
          handTo = await takerOf(connection, subscriptions, row);
          if (handTo) break;
          scanned = row.seq;
          if (row.actorId === connection.botId) continue;
          if (connection.types && !connection.types.has(row.type)) continue;
          if (!(await matches(connection.botId, subscriptions, row))) continue;
          const data = await hydrateObserved(db, connection.botId, {
            type: row.type,
            channelId: row.channelId,
            data: row.data as JsonObject,
          });
          if (!data) continue;
          const frame = await eventFrame(shared, connection.botId, {
            id: `seq:${row.seq}`,
            seq: row.seq,
            type: row.type,
            createdAt: row.createdAt,
            actorId: row.actorId,
            runId: null,
            data,
          });
          sent.push(row.seq);
          connection.inFlight.set(frame.id, { kind: 'observed', runId: null });
          send(connection, frame);
        }
        await save();
      }
    } finally {
      connection.observing = false;
      clearInterval(renew);
      stopWatching();
      observers.delete(connection.id);
      observedAcks.delete(connection.id);
      await releaseCursor(connection, handTo);
    }
  }

  async function matches(botId: string, subscriptions: Subscription[], row: Row) {
    const wanted = subscriptions.filter((subscription) => subscription.type === row.type);
    for (const subscription of wanted) {
      if (subscription.scope === 'workspace') return true;
      if (subscription.scope === 'member_channels' && row.channelId) {
        const [member] = await db
          .select({ userId: channelMembers.userId })
          .from(channelMembers)
          .where(
            and(eq(channelMembers.channelId, row.channelId), eq(channelMembers.userId, botId)),
          );
        if (member) return true;
      }
      if (subscription.scope === 'teams') {
        const issueId = (row.data as { issueId?: string }).issueId;
        if (!issueId) continue;
        const [issue] = await db
          .select({ teamId: issues.teamId })
          .from(issues)
          .where(eq(issues.id, issueId));
        if (issue && subscription.teamIds?.includes(issue.teamId)) return true;
      }
    }
    return false;
  }

  return { startCursor, subscriptionsChanged, observe, releaseCursor, wake };
}
