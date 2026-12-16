import { and, asc, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import {
  botCursors,
  bots,
  channelMembers,
  issues,
  events as eventLog,
  type JsonObject,
} from '@opencompany/db/schema';
import { audit } from '../audit.ts';
import { approvedManifestOf } from '../modules/bots/access.ts';
import type { Subscription } from '../modules/bots/manifest.ts';
import { eventFrame } from './delivery.ts';
import { hydrateObserved } from './payloads.ts';
import { send, type Connection, type Shared } from './shared.ts';

const staleCursorAfter = 7 * 24 * 60 * 60 * 1000;
const observedLease = 30_000;

const headSeq = sql`coalesce(max(${eventLog.seq}), 0)`;

const workspaceHead = (botId: string) =>
  sql`(select ${headSeq} from ${eventLog} where ${eventLog.workspaceId} = (select ${bots.workspaceId} from ${bots} where ${bots.userId} = ${botId}))`;

const ownLease = (connection: Connection) =>
  and(eq(botCursors.botId, connection.botId), eq(botCursors.leaseHolder, connection.id));

export type Observer = ReturnType<typeof createObserver>;

export function createObserver(shared: Shared) {
  const { db, logger, broker, observers, observedAcks } = shared;

  async function subscriptionsOf(botId: string): Promise<Subscription[]> {
    return (await approvedManifestOf(db, botId))?.manifest?.subscriptions ?? [];
  }

  async function startCursor(botId: string) {
    if ((await subscriptionsOf(botId)).length === 0) return;
    await db
      .insert(botCursors)
      .values({ botId, seq: workspaceHead(botId) })
      .onConflictDoNothing({ target: botCursors.botId });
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

  async function skipStale(connection: Connection, seq: number) {
    const [next] = await db
      .select({ createdAt: eventLog.createdAt })
      .from(eventLog)
      .where(and(eq(eventLog.workspaceId, connection.workspaceId), gt(eventLog.seq, seq)))
      .orderBy(asc(eventLog.seq))
      .limit(1);
    if (!next || next.createdAt.getTime() > Date.now() - staleCursorAfter) return seq;
    const [latest] = await db
      .select({ seq: sql<number>`${headSeq}::int` })
      .from(eventLog)
      .where(eq(eventLog.workspaceId, connection.workspaceId));
    const skippedTo = latest?.seq ?? seq;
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
      'bot cursor was over a week behind and moved to now',
    );
    return skippedTo;
  }

  async function observe(connection: Connection) {
    const subscriptions = await subscriptionsOf(connection.botId);
    if (subscriptions.length === 0) return;
    const lease = await acquireCursor(connection.botId, connection.id);
    if (!lease) return;
    connection.observing = true;
    let scanned = await skipStale(connection, lease.seq);
    const sent: number[] = [];
    let advancing = true;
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
      void acquireCursor(connection.botId, connection.id).then((held) => {
        if (!held) connection.observing = false;
      });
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
      void save();
      wake?.();
    };
    observedAcks.set(connection.id, acked);
    try {
      while (connection.observing && !shared.stopped) {
        if (!advancing || connection.inFlight.size >= connection.maxInFlight) {
          await new Promise<void>((resolve) => (wake = resolve));
          wake = undefined;
          continue;
        }
        advancing = false;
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
      clearInterval(renew);
      stopWatching();
      observers.delete(connection.id);
      observedAcks.delete(connection.id);
      await db
        .update(botCursors)
        .set({ leaseHolder: null, leaseExpiresAt: null })
        .where(ownLease(connection));
    }
  }

  async function matches(
    botId: string,
    subscriptions: Subscription[],
    row: typeof eventLog.$inferSelect,
  ) {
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

  return { startCursor, observe };
}
