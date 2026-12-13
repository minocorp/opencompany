import { inArray } from 'drizzle-orm';
import { z } from 'zod';
import { eventSequences } from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import type { Logger } from '../lib/logger.ts';

const channelName = 'opencompany_events';
const flushDelay = 20;
const sweepInterval = 15_000;
const signalsPerNotify = 100;

const Signals = z.array(z.tuple([z.uuid(), z.number().int().positive()]));

export type Watcher = { advance(): void; close(): void };

export type Broker = ReturnType<typeof createBroker>;

export function createBroker(db: Database, channel: Channel, logger: Logger) {
  const watchers = new Map<string, Set<Watcher>>();
  const latest = new Map<string, number>();
  const outbox = new Map<string, number>();
  let flushTimer: NodeJS.Timeout | undefined;
  let sweepTimer: NodeJS.Timeout | undefined;
  let unlisten: (() => Promise<void>) | undefined;
  let stopped = false;

  function advance(workspaceId: string, seq: number) {
    const subscribers = watchers.get(workspaceId);
    if (!subscribers || seq <= (latest.get(workspaceId) ?? 0)) return;
    latest.set(workspaceId, seq);
    for (const watcher of subscribers) watcher.advance();
  }

  function receive(payload: string) {
    const signals = Signals.safeParse(JSON.parse(payload));
    if (!signals.success) return logger.warn({ payload }, 'ignored malformed event signal');
    for (const [workspaceId, seq] of signals.data) advance(workspaceId, seq);
  }

  async function flush() {
    flushTimer = undefined;
    const signals = [...outbox];
    outbox.clear();
    for (let start = 0; start < signals.length; start += signalsPerNotify) {
      const payload = JSON.stringify(signals.slice(start, start + signalsPerNotify));
      await channel.notify(channelName, payload).catch((error: unknown) => {
        logger.warn({ err: error }, 'failed to signal other instances');
      });
    }
  }

  async function sweep() {
    const workspaceIds = [...watchers.keys()];
    if (workspaceIds.length === 0) return;
    const sequences = await db
      .select()
      .from(eventSequences)
      .where(inArray(eventSequences.workspaceId, workspaceIds));
    for (const { workspaceId, lastSeq } of sequences) advance(workspaceId, lastSeq);
  }

  function sweepSafely() {
    sweep().catch((error: unknown) => logger.warn({ err: error }, 'event sweep failed'));
  }

  return {
    async start() {
      unlisten = await channel.listen(channelName, receive, sweepSafely);
      sweepTimer = setInterval(sweepSafely, sweepInterval);
      sweepTimer.unref();
    },

    publish(workspaceId: string, seq: number) {
      if (stopped) return;
      advance(workspaceId, seq);
      outbox.set(workspaceId, Math.max(seq, outbox.get(workspaceId) ?? 0));
      flushTimer ??= setTimeout(() => void flush(), flushDelay);
    },

    watch(workspaceId: string, watcher: Watcher) {
      if (stopped) {
        watcher.close();
        return () => {};
      }
      const subscribers = watchers.get(workspaceId) ?? new Set();
      subscribers.add(watcher);
      watchers.set(workspaceId, subscribers);
      return () => {
        subscribers.delete(watcher);
        if (subscribers.size > 0) return;
        watchers.delete(workspaceId);
        latest.delete(workspaceId);
      };
    },

    async stop() {
      stopped = true;
      clearInterval(sweepTimer);
      clearTimeout(flushTimer);
      await flush();
      await unlisten?.();
      for (const subscribers of watchers.values())
        for (const watcher of subscribers) watcher.close();
    },
  };
}
