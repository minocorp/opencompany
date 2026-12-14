import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';

const reserved = /^\/(?:api|rpc|mcp|auth|health)(?:\/|$)/;

export function web(root: string) {
  const index = readFile(join(root, 'index.html'), 'utf8');
  return new Hono()
    .use('/assets/*', async (c, next) => {
      await next();
      if (c.res.ok) c.res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    })
    .use('/assets/*', serveStatic({ root }))
    .get('*', async (c, next) => {
      if (reserved.test(c.req.path) || c.req.path.startsWith('/assets/')) return next();
      c.header('Cache-Control', 'no-cache');
      return c.html(await index);
    });
}
