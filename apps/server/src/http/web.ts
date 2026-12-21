import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';

const reserved =
  /^\/(?:api|rpc|mcp|oauth|\.well-known|auth|files|avatars|health|collaboration)(?:\/|$)/;
const hashed = /^\/assets\//;
const embedded = /^\/embed(?:\/|\.html$)/;

const embedPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: opencompany-file:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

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
      if (embedded.test(c.req.path)) c.res.headers.set('Content-Security-Policy', embedPolicy);
    })
    .get('/embed/editor/:documentId', serveStatic({ root, path: 'embed.html' }))
    .use('*', serveStatic({ root }))
    .get('*', async (c, next) => {
      if (reserved.test(c.req.path) || hashed.test(c.req.path) || embedded.test(c.req.path))
        return next();
      return c.html(await index);
    });
}
