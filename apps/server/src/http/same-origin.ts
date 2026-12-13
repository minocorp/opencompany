import type { MiddlewareHandler } from 'hono';
import { sessionCookie } from '../auth/cookie.ts';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export function sameOrigin(origin: string): MiddlewareHandler {
  return async (c, next) => {
    if (safeMethods.has(c.req.method)) return next();

    const requestOrigin = c.req.header('origin');
    const foreign = requestOrigin !== undefined && requestOrigin !== origin;
    const unverifiedCookie =
      requestOrigin === undefined && sessionCookie.read(c.req.raw.headers) !== null;
    if (foreign || unverifiedCookie) return c.text('Forbidden', 403);

    return next();
  };
}
