import { createHmac, randomUUID } from 'node:crypto';
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  botCalls,
  botCursors,
  botDeliveries,
  botManifests,
  bots,
  channelMembers,
  issues,
  events as eventLog,
  presences,
  runs,
  users,
  type JsonObject,
} from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import { audit } from '../audit.ts';
import { purgeExpiredTokens } from '../auth/oauth.ts';
import { purgeUnusedClients } from '../auth/oauth-clients.ts';
import { purgeIdempotencyKeys } from '../orpc/idempotency.ts';
import type { Broker } from '../events/broker.ts';
import type { EventLog } from '../events/log.ts';
import type { Logger } from '../lib/logger.ts';
import type { Live } from '../live/live.ts';
import { Manifest, type Subscription } from '../modules/bots/manifest.ts';
import { hydrateAddressed, hydrateObserved, people } from './payloads.ts';
import {
  closeCodes,
  ClientFrame,
  protocolVersion,
  type CallFrame,
  type EventFrame,
  type ServerFrame,
} from '@opencompany/protocol/gateway';
import * as queue from './queue.ts';
import { fireDueSchedules } from './schedules.ts';
import { createUsage } from './usage.ts';
import {
  abandonCancelled,
  expireWaits,
  finishRun,
  interruptStreams,
  stallRuns,
  startRun,
  touchRuns,
  runLimitReached,
} from './runs.ts';

export type Post = (url: string, init: RequestInit) => Promise<Response>;

export type Socket = { send(text: string): void; close(code: number, reason: string): void };

export type CallOutcome =
  | { status: 'completed'; result: JsonObject }
  | { status: 'deferred' }
  | { status: 'expired' }
  | { status: 'offline' };

export type CallRequest = {
  botId: string;
  workspaceId: string;
  userId: string | null;
  type: 'tool.called' | 'call.invited';
  tool?: string;
  surface?: string;
  arguments?: JsonObject;
  context?: JsonObject;
  data?: JsonObject;
  anchor?: { channelId: string; threadId: string | null } | null;
  onceKey?: string | null;
};

type Connection = {
  id: string;
  botId: string;
  workspaceId: string;
  name: string;
  socket: Socket;
  keyId: string | null;
  started: boolean;
  maxInFlight: number;
  types: Set<string> | null;
  inFlight: Map<string, { kind: 'delivery' | 'observed' | 'call'; runId: string | null }>;
  observing: boolean;
  observer: Promise<unknown>;
  closePresence: () => Promise<void>;
};

const Notice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('deliveries'), botId: z.uuid() }),
  z.object({ kind: z.literal('call'), botId: z.uuid(), callId: z.uuid() }),
  z.object({ kind: z.literal('settled'), callId: z.uuid() }),
  z.object({ kind: z.literal('cancel'), botId: z.uuid(), runId: z.uuid() }),
  z.object({ kind: z.literal('revoke'), botId: z.uuid(), keyId: z.uuid().nullable() }),
]);

type Notice = z.infer<typeof Notice>;

const sweepInterval = 5_000;
const runLimitDelay = 15_000;
const staleCursorAfter = 7 * 24 * 60 * 60 * 1000;
const callTimeout = 3_000;
const deferWindow = 15 * 60_000;
const observedLease = 30_000;
const webhookTimeout = 10_000;
const maxConnections = 10;

function signature(secret: string, timestamp: number, body: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export type BotPlatform = ReturnType<typeof createBotPlatform>;

export function createBotPlatform(options: {
  db: Database;
  channel: Channel;
  logger: Logger;
  events: EventLog;
  broker: Broker;
  live: Live;
  post?: Post;
}) {
  const { db, channel, logger, events, broker, live } = options;
  const post = options.post ?? fetch;
  const usage = createUsage(db);
  const connections = new Map<string, Set<Connection>>();
  const waiters = new Map<string, () => void>();
  const pending = new Set<Promise<unknown>>();
  const pumping = new Map<string, Promise<void>>();
  const observers = new Map<string, () => void>();
  const observedAcks = new Map<string, (seq: number) => void>();
  let sweepTimer: NodeJS.Timeout | undefined;
  let unlisten: (() => Promise<void>) | undefined;
  let stopped = false;

  function track<Result>(work: Promise<Result>) {
    pending.add(work);
    void work.finally(() => pending.delete(work));
    return work;
  }

  function safely(work: () => Promise<unknown>, message: string) {
    return track(
      work().catch((error: unknown) => {
        logger.error({ err: error }, message);
      }),
    );
  }

  async function notice(payload: Notice) {
    await channel.notify(queue.botsChannel, JSON.stringify(payload)).catch((error: unknown) => {
      logger.warn({ err: error }, 'failed to signal bot instances');
    });
  }

  function receive(payload: string) {
    const parsed = Notice.safeParse(JSON.parse(payload));
    if (!parsed.success) return;
    const message = parsed.data;
    switch (message.kind) {
      case 'deliveries':
        return kick(message.botId);
      case 'call':
        return void safely(() => sendCall(message.botId, message.callId), 'bot call failed');
      case 'settled':
        return waiters.get(message.callId)?.();
      case 'cancel':
        return cancelLocally(message.botId, message.runId);
      case 'revoke':
        return closeRevoked(message.botId, message.keyId);
    }
  }

  function send(connection: Connection, frame: ServerFrame) {
    connection.socket.send(JSON.stringify(frame));
  }

  function localConnections(botId: string) {
    return [...(connections.get(botId) ?? [])].filter((connection) => connection.started);
  }

  async function isOnline(botId: string) {
    if (localConnections(botId).length > 0) return true;
    const [row] = await db
      .select({ userId: presences.userId })
      .from(presences)
      .where(and(eq(presences.userId, botId), gt(presences.expiresAt, sql`now()`)))
      .limit(1);
    return Boolean(row);
  }

  async function webhookOf(botId: string) {
    const [bot] = await db
      .select({ url: bots.webhookUrl, secret: bots.webhookSecret })
      .from(bots)
      .where(eq(bots.userId, botId));
    return bot?.url && bot.secret ? { url: bot.url, secret: bot.secret } : null;
  }

  async function postSigned(
    target: { url: string; secret: string },
    body: unknown,
    timeout: number,
  ) {
    const text = JSON.stringify(body);
    const timestamp = Math.floor(Date.now() / 1000);
    return post(target.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'opencompany',
        'opencompany-signature': `t=${timestamp},v1=${signature(target.secret, timestamp, text)}`,
      },
      body: text,
      signal: AbortSignal.timeout(timeout),
    });
  }

  async function announceRun(runId: string) {
    const [run] = await db
      .select({ workspaceId: runs.workspaceId, channelId: runs.channelId })
      .from(runs)
      .where(eq(runs.id, runId));
    if (!run) return;
    await events.write(null, async (_tx, emit) =>
      emit(run.workspaceId, { type: 'run.updated', data: { runId } }, { channelId: run.channelId }),
    );
  }

  async function endRun(runId: string | null, status: 'completed' | 'failed') {
    if (!runId) return;
    if (await finishRun(db, runId, status)) await announceRun(runId);
  }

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
      runId = await startRun(db, {
        botId: delivery.botId,
        workspaceId: workspace!.workspaceId,
        anchor: { channelId: hydrated.channelId, threadId: hydrated.threadId },
        requestedBy: await requesterOf(delivery.actorId, hydrated.channelId, hydrated.threadId),
      });
      await db.update(botDeliveries).set({ runId }).where(eq(botDeliveries.id, delivery.id));
      await announceRun(runId);
    }
    const actors = await people(db, [delivery.actorId]);
    usage.count(delivery.botId, 'events');
    return {
      op: 'event',
      id: delivery.id,
      seq: null,
      type: delivery.type,
      createdAt: delivery.createdAt.toISOString(),
      actor: delivery.actorId ? (actors.get(delivery.actorId) ?? null) : null,
      run: runId ? { id: runId } : null,
      data: hydrated.data,
    };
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
    if (stopped) return;
    if (pumping.has(botId)) return;
    const work = pump(botId).finally(() => pumping.delete(botId));
    pumping.set(botId, work);
    void track(work);
  }

  async function pump(botId: string) {
    try {
      for (;;) {
        const ready = localConnections(botId)
          .map((connection) => ({
            connection,
            room: connection.maxInFlight - connection.inFlight.size,
          }))
          .filter(({ room }) => room > 0)
          .sort((left, right) => right.room - left.room);
        const target = ready[0];
        if (!target) return;
        const claimed = await queue.claim(db, botId, target.connection.id, target.room);
        if (claimed.length === 0) return;
        for (const delivery of claimed) {
          if (!localConnections(botId).includes(target.connection)) {
            await queue.release(db, target.connection.id);
            return;
          }
          if (target.connection.types && !target.connection.types.has(delivery.type)) {
            await queue.complete(db, delivery.id, target.connection.id);
            continue;
          }
          const frame = await toFrame(delivery);
          if (frame === 'later') {
            await queue.postpone(db, delivery.id, target.connection.id, runLimitDelay);
            continue;
          }
          if (frame === 'skip') {
            await queue.complete(db, delivery.id, target.connection.id);
            continue;
          }
          target.connection.inFlight.set(delivery.id, {
            kind: 'delivery',
            runId: frame.run?.id ?? null,
          });
          send(target.connection, frame);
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
        const frame = await toFrame(delivery);
        if (frame === 'later') {
          await queue.postpone(db, delivery.id, holder, runLimitDelay);
          continue;
        }
        if (frame === 'skip') {
          await queue.complete(db, delivery.id, holder);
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

  async function subscriptionsOf(botId: string): Promise<Subscription[]> {
    const [row] = await db
      .select({ manifest: botManifests.manifest })
      .from(bots)
      .innerJoin(botManifests, eq(botManifests.id, bots.manifestId))
      .where(eq(bots.userId, botId));
    return row ? Manifest.parse(row.manifest).subscriptions : [];
  }

  async function startCursor(botId: string) {
    if ((await subscriptionsOf(botId)).length === 0) return;
    await db
      .insert(botCursors)
      .values({
        botId,
        seq: sql`(select coalesce(max(${eventLog.seq}), 0) from ${eventLog} where ${eventLog.workspaceId} = (select ${bots.workspaceId} from ${bots} where ${bots.userId} = ${botId}))`,
      })
      .onConflictDoNothing({ target: botCursors.botId });
  }

  async function acquireCursor(botId: string, holder: string) {
    const [lease] = await db
      .insert(botCursors)
      .values({
        botId,
        seq: sql`(select coalesce(max(${eventLog.seq}), 0) from ${eventLog} where ${eventLog.workspaceId} = (select ${bots.workspaceId} from ${bots} where ${bots.userId} = ${botId}))`,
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
      .select({ seq: sql<number>`coalesce(max(${eventLog.seq}), 0)::int` })
      .from(eventLog)
      .where(eq(eventLog.workspaceId, connection.workspaceId));
    const skippedTo = latest?.seq ?? seq;
    await db
      .update(botCursors)
      .set({ seq: skippedTo, updatedAt: new Date() })
      .where(
        and(eq(botCursors.botId, connection.botId), eq(botCursors.leaseHolder, connection.id)),
      );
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
        .where(
          and(eq(botCursors.botId, connection.botId), eq(botCursors.leaseHolder, connection.id)),
        );
    };
    const acked = (seq: number) => {
      const index = sent.indexOf(seq);
      if (index >= 0) sent.splice(index, 1);
      void save();
      wake?.();
    };
    observedAcks.set(connection.id, acked);
    try {
      while (connection.observing && !stopped) {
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
          const actors = await people(db, [row.actorId]);
          const id = `seq:${row.seq}`;
          sent.push(row.seq);
          usage.count(connection.botId, 'events');
          connection.inFlight.set(id, { kind: 'observed', runId: null });
          send(connection, {
            op: 'event',
            id,
            seq: row.seq,
            type: row.type,
            createdAt: row.createdAt.toISOString(),
            actor: row.actorId ? (actors.get(row.actorId) ?? null) : null,
            run: null,
            data,
          });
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
        .where(
          and(eq(botCursors.botId, connection.botId), eq(botCursors.leaseHolder, connection.id)),
        );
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

  async function sendCall(botId: string, callId: string) {
    const target = localConnections(botId)[0];
    if (!target) return false;
    const [call] = await db.select().from(botCalls).where(eq(botCalls.id, callId));
    if (!call || call.status !== 'pending') return true;
    target.inFlight.set(call.id, { kind: 'call', runId: call.runId });
    send(target, callFrame(call));
    return true;
  }

  function callFrame(call: typeof botCalls.$inferSelect): CallFrame {
    usage.count(call.botId, 'events');
    return {
      op: 'call',
      id: call.id,
      type: call.type,
      expiresAt: call.expiresAt.toISOString(),
      run: call.runId ? { id: call.runId } : null,
      data: call.context.data ?? {
        tool: call.tool,
        surface: call.surface,
        arguments: call.arguments,
        context: call.context,
        user: call.context.user ?? null,
      },
    };
  }

  async function settle(
    callId: string,
    status: 'completed' | 'deferred' | 'failed',
    result: JsonObject | null,
  ) {
    const deferred = status === 'deferred';
    const [call] = await db
      .update(botCalls)
      .set({
        status,
        result,
        ...(status === 'failed' && { onceKey: null }),
        ...(deferred
          ? { expiresAt: new Date(Date.now() + deferWindow) }
          : { completedAt: new Date() }),
      })
      .where(
        and(
          eq(botCalls.id, callId),
          inArray(botCalls.status, deferred ? ['pending'] : ['pending', 'deferred']),
        ),
      )
      .returning();
    if (!call) return null;
    if (!deferred) await endRun(call.runId, status === 'completed' ? 'completed' : 'failed');
    waiters.get(callId)?.();
    await notice({ kind: 'settled', callId });
    if (!deferred) await onSettled(call);
    return call;
  }

  let onSettled: (call: typeof botCalls.$inferSelect) => Promise<void> = async () => {};
  let onInterrupted: (messageIds: string[]) => Promise<void> = async () => {};

  async function invoke(request: CallRequest): Promise<CallOutcome & { callId: string }> {
    if (request.onceKey) {
      const [taken] = await db
        .select({ id: botCalls.id })
        .from(botCalls)
        .where(eq(botCalls.onceKey, request.onceKey));
      if (taken) throw new ORPCError('CONFLICT', { message: 'Someone already handled this' });
    }
    let runId: string | null = null;
    if (request.anchor)
      runId = await startRun(db, {
        botId: request.botId,
        workspaceId: request.workspaceId,
        anchor: request.anchor,
        requestedBy: request.userId,
      });
    const [call] = await db
      .insert(botCalls)
      .values({
        botId: request.botId,
        workspaceId: request.workspaceId,
        userId: request.userId,
        type: request.type,
        tool: request.tool ?? null,
        surface: request.surface ?? null,
        arguments: request.arguments ?? {},
        context: { ...request.context, ...(request.data && { data: request.data }) },
        runId,
        onceKey: request.onceKey ?? null,
        expiresAt: new Date(Date.now() + callTimeout),
      })
      .onConflictDoNothing({ target: botCalls.onceKey })
      .returning();
    if (!call) throw new ORPCError('CONFLICT', { message: 'Someone already handled this' });
    if (runId) await announceRun(runId);
    const outcome = await dispatchCall(call);
    if (outcome.status === 'expired' || outcome.status === 'offline') {
      await db
        .update(botCalls)
        .set({ status: 'expired', onceKey: null, completedAt: new Date() })
        .where(and(eq(botCalls.id, call.id), eq(botCalls.status, 'pending')));
      await endRun(runId, 'failed');
    }
    return { ...outcome, callId: call.id };
  }

  async function dispatchCall(call: typeof botCalls.$inferSelect): Promise<CallOutcome> {
    const settled = new Promise<void>((resolve) => waiters.set(call.id, resolve));
    try {
      if (!(await sendCall(call.botId, call.id))) {
        if (await isOnline(call.botId))
          await notice({ kind: 'call', botId: call.botId, callId: call.id });
        else {
          const target = await webhookOf(call.botId);
          if (!target) return { status: 'offline' };
          void track(callWebhook(target, call));
        }
      }
      const timeout = new Promise<'timeout'>((resolve) =>
        setTimeout(() => resolve('timeout'), callTimeout),
      );
      if ((await Promise.race([settled, timeout])) === 'timeout') return { status: 'expired' };
      const [row] = await db.select().from(botCalls).where(eq(botCalls.id, call.id));
      if (row?.status === 'deferred') return { status: 'deferred' };
      if (row?.status === 'completed') return { status: 'completed', result: row.result ?? {} };
      return { status: 'expired' };
    } finally {
      waiters.delete(call.id);
    }
  }

  async function callWebhook(
    target: { url: string; secret: string },
    call: typeof botCalls.$inferSelect,
  ) {
    try {
      const response = await postSigned(target, callFrame(call), callTimeout);
      if (!response.ok) return;
      const body = z
        .object({
          defer: z.boolean().optional(),
          result: z.record(z.string(), z.json()).optional(),
        })
        .safeParse(await response.json().catch(() => ({})));
      if (!body.success) return;
      if (body.data.defer) await settle(call.id, 'deferred', null);
      else await settle(call.id, 'completed', (body.data.result ?? {}) as JsonObject);
    } catch (error) {
      logger.warn({ err: error, callId: call.id }, 'bot call webhook failed');
    }
  }

  function closeRevoked(botId: string, keyId: string | null) {
    for (const connection of connections.get(botId) ?? [])
      if (keyId === null || connection.keyId === keyId)
        connection.socket.close(
          keyId ? closeCodes.unauthorized : closeCodes.removed,
          keyId ? 'Key revoked' : 'Bot removed',
        );
  }

  function cancelLocally(botId: string, runId: string) {
    for (const connection of connections.get(botId) ?? [])
      for (const [id, entry] of connection.inFlight)
        if (entry.runId === runId) send(connection, { op: 'cancel', id, runId });
  }

  async function handle(connection: Connection, frame: ClientFrame) {
    switch (frame.op) {
      case 'start': {
        if (connection.started) return;
        connection.started = true;
        connection.maxInFlight = frame.maxInFlight;
        connection.types = frame.types ? new Set(frame.types) : null;
        kick(connection.botId);
        connection.observer = safely(() => observe(connection), 'bot observer failed');
        for (const call of await db
          .select({ id: botCalls.id })
          .from(botCalls)
          .where(
            and(
              eq(botCalls.botId, connection.botId),
              eq(botCalls.status, 'pending'),
              gt(botCalls.expiresAt, new Date()),
            ),
          ))
          await sendCall(connection.botId, call.id);
        return;
      }
      case 'ack': {
        const entry = connection.inFlight.get(frame.id);
        connection.inFlight.delete(frame.id);
        if (entry?.kind === 'observed')
          observedAcks.get(connection.id)?.(Number(frame.id.slice(4)));
        if (entry?.kind === 'delivery') {
          const done = await queue.complete(db, frame.id, connection.id);
          await endRun(done?.runId ?? null, 'completed');
        }
        kick(connection.botId);
        observers.get(connection.id)?.();
        return;
      }
      case 'nack': {
        const entry = connection.inFlight.get(frame.id);
        connection.inFlight.delete(frame.id);
        if (entry?.kind === 'observed')
          observedAcks.get(connection.id)?.(Number(frame.id.slice(4)));
        if (entry?.kind === 'delivery')
          await failed(
            await queue.fail(
              db,
              frame.id,
              connection.id,
              'The bot reported a failure',
              frame.retry,
            ),
          );
        kick(connection.botId);
        observers.get(connection.id)?.();
        return;
      }
      case 'extend': {
        const entry = connection.inFlight.get(frame.id);
        if (entry?.kind === 'delivery') await queue.extend(db, frame.id, connection.id);
        if (entry?.runId) await touchRuns(db, [entry.runId]);
        return;
      }
      case 'respond': {
        connection.inFlight.delete(frame.id);
        await settle(frame.id, 'completed', frame.result as JsonObject);
        return;
      }
      case 'defer': {
        await settle(frame.id, 'deferred', null);
        return;
      }
    }
  }

  async function sweep() {
    await failed(await queue.sweep(db));
    await purgeExpiredTokens(db);
    await purgeUnusedClients(db);
    await purgeIdempotencyKeys(db);
    await usage.flush();
    await fireDueSchedules(db);
    for (const run of await stallRuns(db)) await announceRun(run.id);
    for (const run of await abandonCancelled(db)) await announceRun(run.id);
    const interrupted = await interruptStreams(db);
    if (interrupted.length > 0) await onInterrupted(interrupted.map(({ id }) => id));
    for (const run of await expireWaits(db)) {
      await queue.enqueue(db, [
        {
          botId: run.botId,
          type: 'run.wait_expired',
          data: { runId: run.id },
          actorId: null,
          priority: true,
        },
      ]);
      await announceRun(run.id);
      kick(run.botId);
    }
    await db
      .update(botCalls)
      .set({ status: 'expired', onceKey: null, completedAt: new Date() })
      .where(and(eq(botCalls.status, 'deferred'), lt(botCalls.expiresAt, new Date())));
    for (const botId of connections.keys()) kick(botId);
    await deliverWebhooks();
  }

  return {
    async start() {
      unlisten = await channel.listen(queue.botsChannel, receive, () => {
        for (const botId of connections.keys()) kick(botId);
      });
      sweepTimer = setInterval(() => void safely(sweep, 'bot sweep failed'), sweepInterval);
      sweepTimer.unref();
    },

    async stop() {
      stopped = true;
      clearInterval(sweepTimer);
      for (const set of connections.values())
        for (const connection of set) connection.socket.close(1001, 'Server is restarting');
      await unlisten?.();
      while (pending.size > 0) await Promise.all(pending);
      await usage.flush();
    },

    async idle() {
      while (pending.size > 0) await Promise.all(pending);
    },

    sweep: () => safely(sweep, 'bot sweep failed'),

    usage,

    async awaitCall(callId: string) {
      const settled = new Promise<void>((resolve) => waiters.set(callId, resolve));
      const read = async () => {
        const [row] = await db.select().from(botCalls).where(eq(botCalls.id, callId));
        return row;
      };
      try {
        const current = await read();
        if (current?.status !== 'deferred') return current ?? null;
        const timeout = new Promise<void>((resolve) =>
          setTimeout(resolve, Math.max(0, current.expiresAt.getTime() - Date.now())).unref(),
        );
        await Promise.race([settled, timeout]);
        return (await read()) ?? null;
      } finally {
        waiters.delete(callId);
      }
    },

    async enqueue(items: queue.Enqueued[]) {
      const created = await queue.enqueue(db, items);
      if (created.length > 0) void safely(deliverWebhooks, 'bot webhook failed');
      return created;
    },

    invoke,
    settle,

    onSettled(listener: (call: typeof botCalls.$inferSelect) => Promise<void>) {
      onSettled = listener;
    },

    onInterrupted(listener: (messageIds: string[]) => Promise<void>) {
      onInterrupted = listener;
    },

    async cancel(botId: string, runId: string) {
      cancelLocally(botId, runId);
      await notice({ kind: 'cancel', botId, runId });
    },

    async revoke(botId: string, keyId: string | null) {
      closeRevoked(botId, keyId);
      await notice({ kind: 'revoke', botId, keyId });
    },

    isOnline,

    connectionsOf(botId: string) {
      return [...(connections.get(botId) ?? [])].map((connection) => ({
        id: connection.id,
        inFlight: connection.inFlight.size,
        maxInFlight: connection.maxInFlight,
        observing: connection.observing,
      }));
    },

    async open(
      bot: { id: string; name: string; workspaceId: string },
      socket: Socket,
      keyId: string | null,
    ) {
      const set = connections.get(bot.id) ?? new Set();
      if (set.size >= maxConnections) {
        socket.close(closeCodes.tooManyConnections, 'Too many connections');
        return null;
      }
      await startCursor(bot.id);
      const presence = await live.connect(bot.workspaceId, bot.id);
      const connection: Connection = {
        id: randomUUID(),
        botId: bot.id,
        workspaceId: bot.workspaceId,
        name: bot.name,
        socket,
        keyId,
        started: false,
        maxInFlight: 10,
        types: null,
        inFlight: new Map(),
        observing: false,
        observer: Promise.resolve(),
        closePresence: presence.close,
      };
      set.add(connection);
      connections.set(bot.id, set);
      send(connection, { op: 'hello', version: protocolVersion, connectionId: connection.id, bot });
      return {
        async message(text: string) {
          let frame: ClientFrame;
          try {
            frame = ClientFrame.parse(JSON.parse(text));
          } catch {
            send(connection, { op: 'error', message: 'Malformed frame' });
            return;
          }
          await handle(connection, frame).catch((error: unknown) => {
            logger.error({ err: error, botId: bot.id }, 'bot frame failed');
          });
        },
        async close() {
          set.delete(connection);
          if (set.size === 0) connections.delete(bot.id);
          connection.observing = false;
          observers.get(connection.id)?.();
          await track(
            (async () => {
              for (const { botId } of await queue.release(db, connection.id)) kick(botId);
              await connection.observer;
              await connection.closePresence();
            })(),
          );
        },
      };
    },
  };
}

const runnable = new Set(['message.created', 'issue.assigned', 'document.mentioned']);
