import type { Context } from 'hono';
import type { Database } from '@opencompany/db';
import { sessionCookie } from '../auth/cookie.ts';
import { validateSession } from '../auth/sessions.ts';

export async function signedInHuman(db: Database, c: Context) {
  const token = sessionCookie.read(c.req.raw.headers);
  const session = token ? await validateSession(db, token) : null;
  return session?.user.kind === 'human' ? session.user : null;
}
