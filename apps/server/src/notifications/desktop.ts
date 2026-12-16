import { randomUUID } from 'node:crypto';
import { and, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { desktopConnections } from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import type { Logger } from '../lib/logger.ts';

const channelName = 'opencompany_desktop';
const heartbeatInterval = 20_000;
const connectionLifetime = 60_000;
const usersPerNotice = 100;

export const DesktopNotification = z.object({
  title: z.string(),
  body: z.string(),
  url: z.string(),
  tag: z.string(),
});

export type DesktopNotification = z.infer<typeof DesktopNotification>;

const Notice = z.object({ userIds: z.array(z.uuid()), notification: DesktopNotification });

type Sink = (notification: DesktopNotification) => void;

export type Desktop = ReturnType<typeof createDesktop>;

/**
 * Notifications for the desktop app, which has no web push. Each open stream is a row that
 * every server instance can see, so push can skip people who are at their desktop.
 */
export function createDesktop(db: Database, channel: Channel, logger: Logger) {
  const instanceId = randomUUID();
  const sinks = new Map<string, Set<Sink>>();
  const streams = new Set<() => void>();
  let heartbeatTimer: NodeJS.Timeout | undefined;
  let unlisten: (() => Promise<void>) | undefined;

  const expiry = () => new Date(Date.now() + connectionLifetime);

  function receive(payload: string) {
    const notice = Notice.safeParse(JSON.parse(payload));
    if (!notice.success) return logger.warn({ payload }, 'ignored malformed desktop notice');
    for (const userId of notice.data.userIds)
      for (const sink of sinks.get(userId) ?? []) sink(notice.data.notification);
  }

  async function heartbeat() {
    await db
      .update(desktopConnections)
      .set({ expiresAt: expiry() })
      .where(eq(desktopConnections.instanceId, instanceId));
    await db.delete(desktopConnections).where(lte(desktopConnections.expiresAt, sql`now()`));
  }

  return {
    async start() {
      unlisten = await channel.listen(channelName, receive, () => {});
      heartbeatTimer = setInterval(() => {
        heartbeat().catch((error: unknown) =>
          logger.warn({ err: error }, 'desktop heartbeat failed'),
        );
      }, heartbeatInterval);
      heartbeatTimer.unref();
    },

    async connect(userId: string) {
      const id = randomUUID();
      const queue: DesktopNotification[] = [];
      let wake: (() => void) | undefined;
      let ended = false;
      const end = () => {
        ended = true;
        wake?.();
      };
      const sink: Sink = (notification) => {
        queue.push(notification);
        wake?.();
      };
      streams.add(end);
      const local = sinks.get(userId) ?? new Set();
      local.add(sink);
      sinks.set(userId, local);
      await db.insert(desktopConnections).values({ id, instanceId, userId, expiresAt: expiry() });

      async function* follow(signal: AbortSignal | undefined) {
        if (signal?.aborted) return;
        signal?.addEventListener('abort', end, { once: true });
        try {
          while (!ended) {
            if (queue.length === 0) await new Promise<void>((resolve) => (wake = resolve));
            wake = undefined;
            yield* queue.splice(0);
          }
        } finally {
          signal?.removeEventListener('abort', end);
        }
      }

      async function close() {
        streams.delete(end);
        local.delete(sink);
        if (local.size === 0) sinks.delete(userId);
        await db.delete(desktopConnections).where(eq(desktopConnections.id, id));
      }

      return { id, follow, close };
    },

    /** Marks a connection away, so its person gets browser push again. */
    async setAway(userId: string, connectionId: string, away: boolean) {
      const updated = await db
        .update(desktopConnections)
        .set({ away })
        .where(and(eq(desktopConnections.id, connectionId), eq(desktopConnections.userId, userId)))
        .returning({ id: desktopConnections.id });
      return updated.length > 0;
    },

    /** Sends to every desktop of these people and returns those at one, who need no push. */
    async deliver(userIds: string[], notification: DesktopNotification) {
      if (userIds.length === 0) return new Set<string>();
      const connected = await db
        .select({ userId: desktopConnections.userId, away: desktopConnections.away })
        .from(desktopConnections)
        .where(
          and(
            inArray(desktopConnections.userId, userIds),
            gt(desktopConnections.expiresAt, sql`now()`),
          ),
        );
      const recipients = [...new Set(connected.map(({ userId }) => userId))];
      for (let start = 0; start < recipients.length; start += usersPerNotice) {
        const notice = { userIds: recipients.slice(start, start + usersPerNotice), notification };
        await channel.notify(channelName, JSON.stringify(notice));
      }
      return new Set(connected.filter(({ away }) => !away).map(({ userId }) => userId));
    },

    async stop() {
      clearInterval(heartbeatTimer);
      for (const end of streams) end();
      await db.delete(desktopConnections).where(eq(desktopConnections.instanceId, instanceId));
      await unlisten?.();
    },
  };
}
