import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { Apns } from './apns.ts';
import { keyHash, openEndpoint, sealEndpoint } from './endpoints.ts';
import { parseVapid, verifyVapid } from './vapid.ts';

export const maxPayloadSize = 2900;

const maxTtl = 28 * 24 * 60 * 60;
const goneReasons = new Set(['BadDeviceToken', 'DeviceTokenNotForTopic', 'Unregistered']);

const Subscription = z.object({
  deviceToken: z.string().regex(/^[0-9a-fA-F]{64,200}$/),
  environment: z.enum(['production', 'development']),
  serverKey: z.base64url(),
  pushType: z.enum(['alert', 'voip']).default('alert'),
});

const Topic = z.string().regex(/^[\w-]{1,32}$/);

const fallbackAlert = { title: 'opencompany', body: 'New notification' };

function ttlOf(header: string | undefined) {
  const seconds = Number(header);
  return Number.isInteger(seconds) && seconds > 0 ? Math.min(seconds, maxTtl) : 0;
}

export function createRelay({
  origin,
  secret,
  apns,
  logger,
  now = () => Date.now(),
}: {
  origin: string;
  secret: Buffer;
  apns: Apns;
  logger: Logger;
  now?: () => number;
}) {
  return new Hono()
    .get('/health', (c) => c.json({ status: 'ok' }))
    .post('/v1/subscriptions', bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
      const input = Subscription.safeParse(await c.req.json().catch(() => null));
      if (!input.success) return c.json({ error: 'invalid_input' }, 400);
      const server = Buffer.from(input.data.serverKey, 'base64url');
      if (server.length !== 65 || server[0] !== 4) return c.json({ error: 'invalid_input' }, 400);
      const id = sealEndpoint(secret, {
        token: input.data.deviceToken.toLowerCase(),
        environment: input.data.environment,
        server: keyHash(server),
        pushType: input.data.pushType,
      });
      return c.json({ endpoint: `${origin}/v1/push/${id}` }, 201);
    })
    .post(
      '/v1/push/:id',
      bodyLimit({
        maxSize: maxPayloadSize,
        onError: (c) => c.text('Payload Too Large', 413),
      }),
      async (c) => {
        const device = openEndpoint(secret, c.req.param('id'));
        if (!device) return c.text('Not Found', 404);
        const vapid = parseVapid(c.req.header('authorization'));
        if (!vapid || !verifyVapid(vapid, origin, Math.floor(now() / 1000)))
          return c.text('Unauthorized', 401);
        if (keyHash(vapid.key) !== device.server) return c.text('Forbidden', 403);
        if (c.req.header('content-encoding')?.toLowerCase() !== 'aes128gcm')
          return c.text('Unsupported Media Type', 415);
        const body = Buffer.from(await c.req.arrayBuffer());
        if (body.length === 0) return c.text('Bad Request', 400);

        const ttl = ttlOf(c.req.header('ttl'));
        const urgency = c.req.header('urgency')?.toLowerCase();
        const topic = Topic.safeParse(c.req.header('topic'));
        const voip = device.pushType === 'voip';
        const m = body.toString('base64url');
        try {
          const delivery = await apns.send({
            token: device.token,
            environment: device.environment,
            pushType: device.pushType,
            priority: !voip && (urgency === 'very-low' || urgency === 'low') ? 5 : 10,
            expiration: ttl === 0 ? 0 : Math.floor(now() / 1000) + ttl,
            collapseId: !voip && topic.success ? topic.data : undefined,
            payload: JSON.stringify(
              voip
                ? { m }
                : { aps: { alert: fallbackAlert, sound: 'default', 'mutable-content': 1 }, m },
            ),
          });
          if (delivery.status === 200) return c.body(null, 201, { TTL: String(ttl) });
          if (delivery.status === 410 || goneReasons.has(delivery.reason ?? ''))
            return c.text('Gone', 410);
          if (delivery.status === 429) return c.text('Too Many Requests', 429);
          logger.warn({ status: delivery.status, reason: delivery.reason }, 'apns refused a push');
          return c.text('Bad Gateway', 502);
        } catch (error) {
          logger.warn({ err: error }, 'apns could not be reached');
          return c.text('Bad Gateway', 502);
        }
      },
    );
}
