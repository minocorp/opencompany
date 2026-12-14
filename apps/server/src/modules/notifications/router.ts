import { openapi } from '@orpc/openapi';
import { z } from 'zod';
import { human } from '../../orpc/base.ts';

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
      }),
    )
    .input(z.object({ endpoint: Endpoint, keys: z.object({ p256dh: Key, auth: Key }) }))
    .handler(async ({ input, context }) => {
      await context.push.subscribe(context.actor.id, { endpoint: input.endpoint, ...input.keys });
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
};
