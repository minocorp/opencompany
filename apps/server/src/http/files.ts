import { Hono } from 'hono';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { identify } from '../auth/actor.ts';
import { requireReadableFile } from '../modules/files/access.ts';
import type { Services } from '../services.ts';

const FileId = z.uuid();

export function files(services: Services) {
  return new Hono().get('/:fileId/:name?', async (c) => {
    const actor = await identify(c.req.raw.headers, services.db);
    if (!actor) return c.text('Unauthorized', 401);
    const fileId = FileId.safeParse(c.req.param('fileId'));
    if (!fileId.success) return c.notFound();

    const file = await requireReadableFile(services.db, fileId.data, actor.id).catch(
      (error: unknown) => {
        if (error instanceof ORPCError && error.code === 'NOT_FOUND') return null;
        throw error;
      },
    );
    if (!file) return c.notFound();

    const response = await services.storage.serve(file, c.req.header('range'));
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
    return response;
  });
}
