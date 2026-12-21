import { Agent } from 'node:https';
import { and, eq, inArray } from 'drizzle-orm';
import { generateVAPIDKeys, sendNotification, WebPushError, type VapidKeys } from 'web-push';
import { z } from 'zod';
import { pushSubscriptions, settings, type pushPurpose } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { publicLookup } from '../lib/addresses.ts';
import type { Logger } from '../lib/logger.ts';
import { unreadCounts } from '../modules/inbox/model.ts';
import { assignmentOf, recipientsOf, ringOf, type Delivery } from './recipients.ts';
import type { Desktop } from './desktop.ts';

export type Push = ReturnType<typeof createPush>;

export type Send = typeof sendNotification;

export type PushPurpose = (typeof pushPurpose.enumValues)[number];

const VapidSetting = z.object({ publicKey: z.string(), privateKey: z.string() });
const vapidSetting = 'vapid_keys';
const day = 60 * 60 * 24;
const ringLifetime = 30;
const goneStatuses = new Set([404, 410]);

/** Sends only to endpoints on public addresses, and connects to the address it checked. */
export const sendToPublicHost: Send = async (subscription, payload, options) => {
  const lookup = await publicLookup(new URL(subscription.endpoint).hostname);
  if (!lookup) throw new Error('Push endpoints must be on public addresses');
  return sendNotification(subscription, payload, { ...options, agent: new Agent({ lookup }) });
};

export function pushSubject(publicUrl: URL) {
  return publicUrl.protocol === 'https:' ? publicUrl.origin : `mailto:push@${publicUrl.hostname}`;
}

export function createPush(
  db: Database,
  logger: Logger,
  { subject, desktop, send = sendToPublicHost }: { subject: string; desktop: Desktop; send?: Send },
) {
  let keys: Promise<VapidKeys> | undefined;

  function vapidKeys() {
    keys ??= loadVapidKeys(db).catch((error: unknown) => {
      keys = undefined;
      throw error;
    });
    return keys;
  }

  async function push(
    { userIds, notification, event }: Delivery,
    purpose: PushPurpose,
    TTL: number,
  ) {
    const subscriptions = await db
      .select()
      .from(pushSubscriptions)
      .where(
        and(inArray(pushSubscriptions.userId, userIds), eq(pushSubscriptions.purpose, purpose)),
      );
    if (subscriptions.length === 0) return;
    const [badges, { publicKey, privateKey }] = await Promise.all([
      unreadCounts(db, [...new Set(subscriptions.map(({ userId }) => userId))]),
      vapidKeys(),
    ]);
    await Promise.all(
      subscriptions.map(async ({ userId, endpoint, p256dh, auth }) => {
        const payload = JSON.stringify({ ...notification, event, badge: badges.get(userId) ?? 0 });
        try {
          await send({ endpoint, keys: { p256dh, auth } }, payload, {
            vapidDetails: { subject, publicKey, privateKey },
            TTL,
            urgency: 'high',
          });
        } catch (error) {
          if (error instanceof WebPushError && goneStatuses.has(error.statusCode)) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
            return;
          }
          logger.warn({ err: error, endpoint }, 'push delivery failed');
        }
      }),
    );
  }

  async function deliver(delivery: Delivery) {
    if (delivery.userIds.length === 0) return;
    const atDesktop = await desktop.deliver(delivery.userIds, delivery.notification);
    const away = delivery.userIds.filter((userId) => !atDesktop.has(userId));
    if (away.length > 0) await push({ ...delivery, userIds: away }, 'alerts', day);
  }

  return {
    async publicKey() {
      return (await vapidKeys()).publicKey;
    },

    async subscribe(
      userId: string,
      subscription: { endpoint: string; p256dh: string; auth: string; purpose: PushPurpose },
    ) {
      await db
        .insert(pushSubscriptions)
        .values({ userId, ...subscription })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: {
            userId,
            p256dh: subscription.p256dh,
            auth: subscription.auth,
            purpose: subscription.purpose,
          },
        });
    },

    async unsubscribe(userId: string, endpoint: string) {
      await db
        .delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
    },

    async notifyAssignment(issueId: string, actorId: string) {
      try {
        const delivery = await assignmentOf(db, issueId, actorId);
        if (delivery) await deliver(delivery);
      } catch (error) {
        logger.error({ err: error, issueId }, 'push notification failed');
      }
    },

    async notifyMessage(messageId: string) {
      try {
        const delivery = await recipientsOf(db, messageId);
        if (delivery) await deliver(delivery);
      } catch (error) {
        logger.error({ err: error, messageId }, 'push notification failed');
      }
    },

    async notifyCall(callId: string) {
      try {
        const delivery = await ringOf(db, callId);
        if (delivery) await push(delivery, 'calls', ringLifetime);
      } catch (error) {
        logger.error({ err: error, callId }, 'push notification failed');
      }
    },
  };
}

async function loadVapidKeys(db: Database): Promise<VapidKeys> {
  const stored = await readVapidKeys(db);
  if (stored) return stored;
  await db
    .insert(settings)
    .values({ name: vapidSetting, value: JSON.stringify(generateVAPIDKeys()) })
    .onConflictDoNothing();
  return (await readVapidKeys(db))!;
}

async function readVapidKeys(db: Database) {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.name, vapidSetting));
  return row && VapidSetting.parse(JSON.parse(row.value));
}
