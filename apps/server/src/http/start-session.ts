import type { Context } from 'hono';
import { sessionCookie } from '../auth/cookie.ts';
import { createSession } from '../auth/sessions.ts';
import type { Services } from '../services.ts';

export async function startSession(
  { db, secureCookies }: Pick<Services, 'db' | 'secureCookies'>,
  c: Context,
  userId: string,
  duration?: number,
) {
  const { token, expiresAt } = await createSession(db, userId, {
    userAgent: c.req.header('user-agent'),
    ...(duration !== undefined && { duration }),
  });
  return { 'Set-Cookie': sessionCookie.set(token, expiresAt, secureCookies) };
}
