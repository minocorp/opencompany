import { createHmac } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { botCalls, bots, presences, runs } from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import type { ServerFrame } from '@opencompany/protocol/gateway';
import type { Broker } from '../events/broker.ts';
import type { EventLog } from '../events/log.ts';
import type { Logger } from '../lib/logger.ts';
import { createTracker } from '../lib/tracker.ts';
import { announceRun, finishRun } from '../modules/runs/model.ts';
import { createMeter } from './meter.ts';
import * as queue from './queue.ts';

export type Post = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<Response>;

export type Socket = { send(text: string): void; close(code: number, reason: string): void };

export type Connection = {
  id: string;
  botId: string;
  workspaceId: string;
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

export const Notice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('deliveries'), botId: z.uuid() }),
  z.object({ kind: z.literal('call'), botId: z.uuid(), callId: z.uuid() }),
  z.object({ kind: z.literal('settled'), callId: z.uuid() }),
  z.object({ kind: z.literal('cancel'), botId: z.uuid(), runId: z.uuid() }),
  z.object({ kind: z.literal('revoke'), botId: z.uuid(), keyId: z.uuid().nullable() }),
  z.object({ kind: z.literal('observe'), botId: z.uuid() }),
]);

type Notice = z.infer<typeof Notice>;

type BotCall = typeof botCalls.$inferSelect;

function signature(secret: string, timestamp: number, body: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function send(connection: Connection, frame: ServerFrame) {
  connection.socket.send(JSON.stringify(frame));
}

export type Shared = ReturnType<typeof createShared>;

export function createShared(options: {
  db: Database;
  channel: Channel;
  logger: Logger;
  events: EventLog;
  broker: Broker;
  post: Post;
}) {
  const { db, channel, logger, events, post } = options;
  const connections = new Map<string, Set<Connection>>();

  async function notice(payload: Notice) {
    await channel.notify(queue.botsChannel, JSON.stringify(payload)).catch((error: unknown) => {
      logger.warn({ err: error }, 'failed to signal bot instances');
    });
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

  async function announce(runId: string) {
    const [run] = await db
      .select({ id: runs.id, workspaceId: runs.workspaceId, channelId: runs.channelId })
      .from(runs)
      .where(eq(runs.id, runId));
    if (run) await announceRun(events, null, run);
  }

  async function endRun(runId: string | null, status: 'completed' | 'failed') {
    if (!runId) return;
    if (await finishRun(db, runId, status)) await announce(runId);
  }

  return {
    db,
    logger,
    broker: options.broker,
    usage: createMeter(db),
    ...createTracker(logger),
    connections,
    waiters: new Map<string, () => void>(),
    observers: new Map<string, () => void>(),
    observedAcks: new Map<string, (seq: number) => void>(),
    stopped: false,
    onSettled: (async () => {}) as (call: BotCall) => Promise<void>,
    onInterrupted: (async () => {}) as (messageIds: string[]) => Promise<void>,
    notice,
    localConnections,
    isOnline,
    webhookOf,
    postSigned,
    announce,
    endRun,
  };
}
