import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { findWebhook, receive } from '../modules/webhooks/receive.ts';
import type { Services } from '../services.ts';
import { parseJson } from './json.ts';

const Params = z.object({ webhookId: z.uuid(), token: z.string().min(1).max(200) });

const Payload = z.object({
  text: z.string().trim().min(1).max(40_000),
  name: z.string().trim().min(1).max(80).optional(),
  avatarUrl: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .optional(),
});

export function hooks(services: Services) {
  return new Hono().post('/:webhookId/:token', bodyLimit({ maxSize: 64 * 1024 }), async (c) => {
    const params = Params.safeParse(c.req.param());
    if (!params.success) return c.json({ error: 'Unknown webhook' }, 404);

    const webhook = await findWebhook(services.db, params.data.webhookId, params.data.token);
    if (!webhook) return c.json({ error: 'Unknown webhook' }, 404);
    if (webhook.archivedAt) return c.json({ error: 'The channel is archived' }, 410);

    const payload = await parseJson(c, Payload);
    if (!payload.success)
      return c.json(
        { error: 'Send JSON like {"text": "Hello"}', issues: payload.error.issues },
        400,
      );

    return c.json({ id: await receive(services, webhook, payload.data) }, 201);
  });
}
