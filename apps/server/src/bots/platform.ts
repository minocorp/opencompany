import { eq } from 'drizzle-orm';
import { botCalls } from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import type { Broker } from '../events/broker.ts';
import type { EventLog } from '../events/log.ts';
import type { Logger } from '../lib/logger.ts';
import type { Live } from '../live/live.ts';
import { createCalls } from './calls.ts';
import { createConnections } from './connections.ts';
import { createDelivery } from './delivery.ts';
import { createObserver } from './observe.ts';
import * as queue from './queue.ts';
import { createShared, Notice, type Post } from './shared.ts';
import { createSweep } from './sweep.ts';

const sweepInterval = 5_000;

export type BotPlatform = ReturnType<typeof createBotPlatform>;

export function createBotPlatform(options: {
  db: Database;
  channel: Channel;
  logger: Logger;
  events: EventLog;
  broker: Broker;
  live: Live;
  post: Post;
}) {
  const { db, channel, live } = options;
  const shared = createShared(options);
  const { usage, connections, waiters, safely, idle, notice, isOnline } = shared;
  const delivery = createDelivery(shared);
  const observer = createObserver(shared);
  const calls = createCalls(shared);
  const sweep = createSweep(shared, delivery, calls);
  const { cancelLocally, closeRevoked, connectionsOf, open } = createConnections(
    shared,
    live,
    delivery,
    observer,
    calls,
  );
  const { kick, deliverWebhooks } = delivery;
  const { sendCall, invoke, settle } = calls;
  let sweepTimer: NodeJS.Timeout | undefined;
  let unlisten: (() => Promise<void>) | undefined;

  function receive(payload: string) {
    const parsed = Notice.safeParse(JSON.parse(payload));
    if (!parsed.success) return;
    const message = parsed.data;
    switch (message.kind) {
      case 'deliveries':
        return kick(message.botId);
      case 'call':
        return void safely(sendCall(message.botId, message.callId), 'bot call failed');
      case 'settled':
        return waiters.get(message.callId)?.();
      case 'cancel':
        return cancelLocally(message.botId, message.runId);
      case 'revoke':
        return closeRevoked(message.botId, message.keyId);
      case 'observe':
        return observer.wake(message.botId);
    }
  }

  return {
    async start() {
      unlisten = await channel.listen(queue.botsChannel, receive, () => {
        for (const botId of connections.keys()) kick(botId);
      });
      sweepTimer = setInterval(() => void safely(sweep(), 'bot sweep failed'), sweepInterval);
      sweepTimer.unref();
    },

    async stop() {
      shared.stopped = true;
      clearInterval(sweepTimer);
      for (const set of connections.values())
        for (const connection of set) connection.socket.close(1001, 'Server is restarting');
      await unlisten?.();
      await idle();
      await usage.flush();
    },

    idle,

    sweep: () => safely(sweep(), 'bot sweep failed'),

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
      if (created.length > 0) void safely(deliverWebhooks(), 'bot webhook failed');
      return created;
    },

    invoke,
    settle,

    onSettled(listener: (call: typeof botCalls.$inferSelect) => Promise<void>) {
      shared.onSettled = listener;
    },

    onInterrupted(listener: (messageIds: string[]) => Promise<void>) {
      shared.onInterrupted = listener;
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

    subscriptionsChanged: observer.subscriptionsChanged,

    connectionsOf,

    open,
  };
}
