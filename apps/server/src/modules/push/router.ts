import { openapi } from '@orpc/openapi';
import { ORPCError, eventIterator } from '@orpc/server';
import { z } from 'zod';
import { DesktopNotification } from '../../notifications/desktop.ts';
import { human } from '../../orpc/base.ts';

const DesktopItem = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected'), data: z.object({ connectionId: z.uuid() }) }),
  z.object({ type: z.literal('notification'), data: DesktopNotification }),
]);

const Endpoint = z.url().startsWith('https://').max(2048);
const Key = z
  .string()
  .regex(/^[\w-]+=*$/)
  .max(256);

export const notifications = {
  pushKey: human
    .meta(
      openapi({
        method: 'GET',
        path: '/notifications/push-key',
        summary: 'Get the key browsers use to subscribe to push notifications',
      }),
    )
    .output(z.object({ publicKey: z.string() }))
    .handler(async ({ context }) => ({ publicKey: await context.push.publicKey() })),

  subscribe: human
    .meta(
      openapi({
        method: 'POST',
        path: '/notifications/subscriptions',
        summary: 'Receive push notifications in this browser',
        description:
          'An `alerts` subscription, the default, gets notifications. A `calls` subscription gets only rings for direct calls, for apps that show incoming calls.',
      }),
    )
    .input(
      z.object({
        endpoint: Endpoint,
        keys: z.object({ p256dh: Key, auth: Key }),
        purpose: z.enum(['alerts', 'calls']).default('alerts'),
      }),
    )
    .handler(async ({ input, context }) => {
      await context.push.subscribe(context.actor.id, {
        endpoint: input.endpoint,
        ...input.keys,
        purpose: input.purpose,
      });
    }),

  unsubscribe: human
    .meta(
      openapi({
        method: 'DELETE',
        path: '/notifications/subscriptions',
        summary: 'Stop push notifications in a browser',
      }),
    )
    .input(z.object({ endpoint: Endpoint }))
    .handler(async ({ input, context }) => {
      await context.push.unsubscribe(context.actor.id, input.endpoint);
    }),

  stream: human
    .meta(
      openapi({
        method: 'GET',
        path: '/notifications/stream',
        summary: 'Stream notifications to a desktop app',
        description:
          'Sends `connected` first, with the id to report away status for, then each notification as push would. While a stream is open and not away, push to browsers skips this person.',
      }),
    )
    .output(eventIterator(DesktopItem))
    .handler(async function* ({ context, signal }) {
      const connection = await context.desktop.connect(context.actor.id);
      const access = context.revocations.watch(context.actor, signal);
      try {
        yield { type: 'connected' as const, data: { connectionId: connection.id } };
        for await (const notification of connection.follow(access.signal))
          yield { type: 'notification' as const, data: notification };
        access.check();
      } finally {
        access.release();
        await connection.close();
      }
    }),

  setAway: human
    .meta(
      openapi({
        method: 'PUT',
        path: '/notifications/stream/{connectionId}/away',
        summary: 'Say whether the person at a desktop app is away',
        description: 'While away, browsers get push again.',
      }),
    )
    .input(z.object({ connectionId: z.uuid(), away: z.boolean() }))
    .handler(async ({ input, context }) => {
      if (!(await context.desktop.setAway(context.actor.id, input.connectionId, input.away)))
        throw new ORPCError('NOT_FOUND', { message: 'No such desktop connection' });
    }),
};
