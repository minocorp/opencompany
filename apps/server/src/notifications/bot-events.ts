import { createHmac } from 'node:crypto';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { botDeliveries, bots, issues } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Logger } from '../lib/logger.ts';
import { findIssue } from '../modules/issues/access.ts';
import { findMessage } from '../modules/messages/access.ts';
import { audienceOf } from './recipients.ts';

export type BotEvents = ReturnType<typeof createBotEvents>;

type Post = (url: string, init: RequestInit) => Promise<Response>;

type Payload = { type: string; workspaceId: string } & Record<string, unknown>;

export type Invocation = {
  id: string;
  botId: string;
  userId: string;
  channelId: string;
  threadId: string | null;
  name: string;
  arguments: Record<string, string | number | boolean>;
  workspaceId: string;
};

const retryDelays = [10, 30, 120, 600, 1800, 3600, 3 * 3600, 6 * 3600].map(
  (seconds) => seconds * 1000,
);
const lease = 60_000;
const batchSize = 20;
const sweepInterval = 5_000;
const requestTimeout = 10_000;

export function signature(secret: string, timestamp: number, body: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function createBotEvents(db: Database, logger: Logger, post: Post = fetch) {
  let timer: NodeJS.Timeout | undefined;
  let draining: Promise<void> | undefined;
  let stopped = false;
  const pending = new Set<Promise<unknown>>();

  function track<Result>(work: Promise<Result>) {
    pending.add(work);
    void work.finally(() => pending.delete(work));
    return work;
  }

  async function reachable(botIds: string[]) {
    if (botIds.length === 0) return [];
    const rows = await db
      .select({ userId: bots.userId })
      .from(bots)
      .where(and(inArray(bots.userId, botIds), isNotNull(bots.eventUrl)));
    return rows.map(({ userId }) => userId);
  }

  async function enqueue(deliveries: { botId: string; payload: Payload }[]) {
    if (deliveries.length === 0) return;
    await db.insert(botDeliveries).values(deliveries);
    kick();
  }

  function kick() {
    if (stopped) return;
    draining ??= drain().finally(() => {
      draining = undefined;
    });
  }

  async function claim() {
    const due = db
      .select({ id: botDeliveries.id })
      .from(botDeliveries)
      .where(sql`${botDeliveries.nextAttemptAt} <= now()`)
      .orderBy(botDeliveries.nextAttemptAt)
      .limit(batchSize)
      .for('update', { skipLocked: true });
    return db
      .update(botDeliveries)
      .set({
        attempts: sql`${botDeliveries.attempts} + 1`,
        nextAttemptAt: new Date(Date.now() + lease),
      })
      .where(inArray(botDeliveries.id, due))
      .returning({
        id: botDeliveries.id,
        botId: botDeliveries.botId,
        payload: botDeliveries.payload,
        attempts: botDeliveries.attempts,
      });
  }

  async function send(delivery: Awaited<ReturnType<typeof claim>>[number]) {
    const [bot] = await db
      .select({ eventUrl: bots.eventUrl, eventSecret: bots.eventSecret })
      .from(bots)
      .where(eq(bots.userId, delivery.botId));
    if (!bot?.eventUrl || !bot.eventSecret) {
      await db.delete(botDeliveries).where(eq(botDeliveries.id, delivery.id));
      return;
    }
    const body = JSON.stringify({ id: delivery.id, ...delivery.payload });
    const timestamp = Math.floor(Date.now() / 1000);
    let failure: string;
    try {
      const response = await post(bot.eventUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'opencompany',
          'opencompany-delivery': delivery.id,
          'opencompany-signature': `t=${timestamp},v1=${signature(bot.eventSecret, timestamp, body)}`,
        },
        body,
        signal: AbortSignal.timeout(requestTimeout),
      });
      if (response.ok) {
        await db.delete(botDeliveries).where(eq(botDeliveries.id, delivery.id));
        return;
      }
      failure = `status ${response.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    const delay = retryDelays[delivery.attempts - 1];
    if (delay === undefined) {
      logger.warn({ deliveryId: delivery.id, botId: delivery.botId, failure }, 'bot event dropped');
      await db.delete(botDeliveries).where(eq(botDeliveries.id, delivery.id));
      return;
    }
    await db
      .update(botDeliveries)
      .set({ nextAttemptAt: new Date(Date.now() + delay) })
      .where(eq(botDeliveries.id, delivery.id));
  }

  async function drain() {
    try {
      for (;;) {
        const claimed = await claim();
        if (claimed.length === 0) return;
        await Promise.all(claimed.map(send));
      }
    } catch (error) {
      logger.error({ err: error }, 'bot event delivery failed');
    }
  }

  return {
    start() {
      timer = setInterval(kick, sweepInterval);
      kick();
    },

    async stop() {
      stopped = true;
      clearInterval(timer);
      await draining;
    },

    async idle() {
      while (pending.size > 0) await Promise.all(pending);
      await draining;
    },

    message(messageId: string) {
      return track(announceMessage(messageId));
    },

    assignment(issueId: string, actorId: string) {
      return track(announceAssignment(issueId, actorId));
    },

    command(invocation: Invocation) {
      return track(announceCommand(invocation));
    },
  };

  async function announceMessage(messageId: string) {
    try {
      const audience = await audienceOf(db, messageId);
      if (!audience) return;
      const botIds = await reachable(audience.userIds);
      if (botIds.length === 0) return;
      const message = await findMessage(db, messageId);
      const reasonFor = (botId: string) =>
        audience.mentionedIds.includes(botId)
          ? 'mention'
          : audience.message.kind === 'direct'
            ? 'direct'
            : 'thread';
      await enqueue(
        botIds.map((botId) => ({
          botId,
          payload: {
            type: 'message',
            workspaceId: audience.message.workspaceId,
            reason: reasonFor(botId),
            message,
          },
        })),
      );
    } catch (error) {
      logger.error({ err: error, messageId }, 'bot event failed');
    }
  }

  async function announceAssignment(issueId: string, actorId: string) {
    try {
      const [assigned] = await db
        .select({ assigneeId: issues.assigneeId })
        .from(issues)
        .where(eq(issues.id, issueId));
      if (!assigned?.assigneeId || assigned.assigneeId === actorId) return;
      const [botId] = await reachable([assigned.assigneeId]);
      if (!botId) return;
      const issue = (await findIssue(db, issueId))!;
      await enqueue([
        {
          botId,
          payload: { type: 'issue.assigned', workspaceId: issue.workspaceId, actorId, issue },
        },
      ]);
    } catch (error) {
      logger.error({ err: error, issueId }, 'bot event failed');
    }
  }

  async function announceCommand(invocation: Invocation) {
    const [botId] = await reachable([invocation.botId]);
    if (!botId) return false;
    const { workspaceId, ...rest } = invocation;
    await enqueue([{ botId, payload: { type: 'command', workspaceId, invocation: rest } }]);
    return true;
  }
}
