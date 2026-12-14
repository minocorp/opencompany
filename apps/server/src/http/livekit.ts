import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { CallKeeper } from '../modules/calls/keeper.ts';
import type { Media } from '../modules/calls/media.ts';
import type { Logger } from '../lib/logger.ts';

export function livekit(media: Media, keeper: CallKeeper, logger: Logger) {
  return new Hono().post('/webhook', bodyLimit({ maxSize: 64 * 1024 }), async (c) => {
    const body = await c.req.text();
    const event = await media
      .receive(body, c.req.header('authorization'))
      .catch((error: unknown) => {
        logger.warn({ err: error }, 'rejected media webhook');
        return undefined;
      });
    if (event === undefined) return c.text('Unauthorized', 401);
    if (event) await keeper.apply(event);
    return c.body(null, 204);
  });
}
