import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';

const reserved =
  /^\/(?:api|rpc|mcp|oauth|\.well-known|auth|files|avatars|health|collaboration)(?:\/|$)/;
const hashed = /^\/assets\//;

export function web(root: string) {
  const index = readFile(join(root, 'index.html'), 'utf8');
  return new Hono()
    .use('*', async (c, next) => {
      await next();
      if (!c.res.ok) return;
      c.res.headers.set(
        'Cache-Control',
        hashed.test(c.req.path) ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
    })
    .use('*', serveStatic({ root }))
    .get('*', async (c, next) => {
      if (reserved.test(c.req.path) || hashed.test(c.req.path)) return next();
      return c.html(await index);
    });
}
