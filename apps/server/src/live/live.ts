import { randomUUID } from 'node:crypto';
import { and, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { channelMembers, channels, messages, presences } from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import type { Logger } from '../lib/logger.ts';
import { isOpen } from '../modules/channels/access.ts';

const channelName = 'opencompany_live';
const heartbeatInterval = 20_000;
const presenceLifetime = 60_000;
const refreshDelay = 50;

export const Signal = z.discriminatedUnion('type', [
  z.object({ type: z.literal('presence'), data: z.object({ online: z.array(z.uuid()) }) }),
  z.object({
    type: z.literal('typing'),
    data: z.object({
      channelId: z.uuid(),
      threadId: z.uuid().nullable(),
      userId: z.uuid(),
      status: z.string().nullable(),
    }),
  }),
  z.object({
    type: z.literal('stream'),
    data: z.object({
      messageId: z.uuid(),
      channelId: z.uuid(),
      threadId: z.uuid().nullable(),
      body: z.string(),
      ui: z.json().nullable(),
      streaming: z.boolean(),
    }),
  }),
]);

export type Signal = z.infer<typeof Signal>;

const Notice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('presence'), workspaceId: z.uuid() }),
  z.object({
    kind: z.literal('typing'),
    workspaceId: z.uuid(),
    channelId: z.uuid(),
    threadId: z.uuid().nullable(),
    userId: z.uuid(),
    status: z.string().nullable(),
    audience: z.array(z.uuid()),
  }),
  z.object({ kind: z.literal('stream'), workspaceId: z.uuid(), messageId: z.uuid() }),
]);

type Notice = z.infer<typeof Notice>;

export type Signals = { take(): Signal[]; listen(listener: () => void): () => void };

type Sink = { userId: string; push(signal: Signal): void };

export type Live = ReturnType<typeof createLive>;

export function createLive(db: Database, channel: Channel, logger: Logger) {
  const instanceId = randomUUID();
  const sinks = new Map<string, Set<Sink>>();
  const connections = new Map<string, number>();
  const snapshots = new Map<string, string>();
  const refreshes = new Map<string, NodeJS.Timeout>();
  let heartbeatTimer: NodeJS.Timeout | undefined;
  let unlisten: (() => Promise<void>) | undefined;

  const expiry = () => new Date(Date.now() + presenceLifetime);

  async function announce(notice: Notice) {
    await channel.notify(channelName, JSON.stringify(notice)).catch((error: unknown) => {
      logger.warn({ err: error }, 'failed to signal other instances');
    });
  }

  async function online(workspaceId: string) {
    const rows = await db
      .selectDistinct({ userId: presences.userId })
      .from(presences)
      .where(and(eq(presences.workspaceId, workspaceId), gt(presences.expiresAt, sql`now()`)));
    return rows.map(({ userId }) => userId).sort();
  }

  async function refresh(workspaceId: string) {
    refreshes.delete(workspaceId);
    const local = sinks.get(workspaceId);
    if (!local) return;
    const userIds = await online(workspaceId);
    const snapshot = userIds.join(',');
    if (snapshots.get(workspaceId) === snapshot) return;
    snapshots.set(workspaceId, snapshot);
    for (const sink of local) sink.push({ type: 'presence', data: { online: userIds } });
  }

  function scheduleRefresh(workspaceId: string) {
    if (!sinks.has(workspaceId) || refreshes.has(workspaceId)) return;
    refreshes.set(
      workspaceId,
      setTimeout(() => {
        refresh(workspaceId).catch((error: unknown) =>
          logger.warn({ err: error }, 'presence refresh failed'),
        );
      }, refreshDelay),
    );
  }

  async function deliverStream(workspaceId: string, messageId: string) {
    const local = sinks.get(workspaceId);
    if (!local?.size) return;
    const [message] = await db
      .select({
        channelId: messages.channelId,
        threadId: messages.threadId,
        body: messages.body,
        ui: messages.ui,
        streaming: messages.streaming,
        kind: channels.kind,
      })
      .from(messages)
      .innerJoin(channels, eq(channels.id, messages.channelId))
      .where(eq(messages.id, messageId));
    if (!message) return;
    const userIds = [...new Set([...local].map((sink) => sink.userId))];
    const audience = isOpen(message.kind)
      ? new Set(userIds)
      : new Set(
          (
            await db
              .select({ userId: channelMembers.userId })
              .from(channelMembers)
              .where(
                and(
                  eq(channelMembers.channelId, message.channelId),
                  inArray(channelMembers.userId, userIds),
                ),
              )
          ).map(({ userId }) => userId),
        );
    const data = {
      messageId,
      channelId: message.channelId,
      threadId: message.threadId,
      body: message.body,
      ui: message.ui,
      streaming: message.streaming,
    };
    for (const sink of local) if (audience.has(sink.userId)) sink.push({ type: 'stream', data });
  }

  function receive(payload: string) {
    const notice = Notice.safeParse(JSON.parse(payload));
    if (!notice.success) return logger.warn({ payload }, 'ignored malformed live signal');
    const { data } = notice;
    if (data.kind === 'presence') return scheduleRefresh(data.workspaceId);
    if (data.kind === 'stream')
      return void deliverStream(data.workspaceId, data.messageId).catch((error: unknown) =>
        logger.warn({ err: error }, 'failed to deliver a streamed message'),
      );
    const audience = new Set(data.audience);
    for (const sink of sinks.get(data.workspaceId) ?? []) {
      if (sink.userId === data.userId || !audience.has(sink.userId)) continue;
      sink.push({
        type: 'typing',
        data: {
          channelId: data.channelId,
          threadId: data.threadId,
          userId: data.userId,
          status: data.status,
        },
      });
    }
  }

  async function heartbeat() {
    await db
      .update(presences)
      .set({ expiresAt: expiry() })
      .where(eq(presences.instanceId, instanceId));
    const expired = await db
      .delete(presences)
      .where(lte(presences.expiresAt, sql`now()`))
      .returning({ workspaceId: presences.workspaceId });
    for (const workspaceId of new Set(expired.map((row) => row.workspaceId)))
      await announce({ kind: 'presence', workspaceId });
  }

  async function arrive(workspaceId: string, userId: string) {
    await db
      .insert(presences)
      .values({ instanceId, workspaceId, userId, expiresAt: expiry() })
      .onConflictDoUpdate({
        target: [presences.instanceId, presences.workspaceId, presences.userId],
        set: { expiresAt: expiry() },
      });
    await announce({ kind: 'presence', workspaceId });
  }

  async function leave(workspaceId: string, userId: string) {
    await db
      .delete(presences)
      .where(
        and(
          eq(presences.instanceId, instanceId),
          eq(presences.workspaceId, workspaceId),
          eq(presences.userId, userId),
        ),
      );
    await announce({ kind: 'presence', workspaceId });
  }

  return {
    async start() {
      unlisten = await channel.listen(channelName, receive, () => {
        for (const workspaceId of sinks.keys()) scheduleRefresh(workspaceId);
      });
      heartbeatTimer = setInterval(() => {
        heartbeat().catch((error: unknown) =>
          logger.warn({ err: error }, 'presence heartbeat failed'),
        );
      }, heartbeatInterval);
      heartbeatTimer.unref();
    },

    async connect(workspaceId: string, userId: string) {
      const queue: Signal[] = [];
      const listeners = new Set<() => void>();
      const sink: Sink = {
        userId,
        push(signal) {
          queue.push(signal);
          for (const listener of listeners) listener();
        },
      };
      const local = sinks.get(workspaceId) ?? new Set();
      local.add(sink);
      sinks.set(workspaceId, local);

      const key = `${workspaceId}:${userId}`;
      const count = (connections.get(key) ?? 0) + 1;
      connections.set(key, count);

      const release = () => {
        local.delete(sink);
        if (local.size === 0) {
          sinks.delete(workspaceId);
          snapshots.delete(workspaceId);
        }
        const remaining = (connections.get(key) ?? 1) - 1;
        if (remaining > 0) connections.set(key, remaining);
        else connections.delete(key);
        return remaining === 0;
      };

      const close = async () => {
        if (release()) await leave(workspaceId, userId);
      };

      try {
        if (count === 1) await arrive(workspaceId, userId);
        sink.push({ type: 'presence', data: { online: await online(workspaceId) } });
      } catch (error) {
        await close().catch((cleanup: unknown) =>
          logger.warn({ err: cleanup }, 'failed to clear presence'),
        );
        throw error;
      }

      const signals: Signals = {
        take: () => queue.splice(0),
        listen(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };

      return { signals, close };
    },

    async stream(workspaceId: string, messageId: string) {
      await announce({ kind: 'stream', workspaceId, messageId });
    },

    async typing(notice: Omit<Extract<Notice, { kind: 'typing' }>, 'kind'>) {
      await announce({ kind: 'typing', ...notice });
    },

    async stop() {
      clearInterval(heartbeatTimer);
      for (const timer of refreshes.values()) clearTimeout(timer);
      const left = await db
        .delete(presences)
        .where(eq(presences.instanceId, instanceId))
        .returning({ workspaceId: presences.workspaceId });
      for (const workspaceId of new Set(left.map((row) => row.workspaceId)))
        await announce({ kind: 'presence', workspaceId });
      await unlisten?.();
    },
  };
}
