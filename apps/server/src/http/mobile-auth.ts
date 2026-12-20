import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { eq } from 'drizzle-orm';
import { sessions, users } from '@opencompany/db/schema';
import {
  AppRedemption,
  appReturn,
  Challenge,
  issueAppCode,
  redeemAppCode,
} from '../auth/app-sign-in.ts';
import { sessionCookie } from '../auth/cookie.ts';
import {
  appSessionPrefix,
  createSession,
  deleteSessions,
  validateSession,
} from '../auth/sessions.ts';
import type { Services } from '../services.ts';
import { invalidInput, parseJson } from './json.ts';

const freshFor = 5 * 60 * 1000;
const maxBodySize = 4 * 1024;

export function mobileAuth(services: Services) {
  const { db, secureCookies, revocations } = services;

  async function freshSession(headers: Headers) {
    const token = sessionCookie.read(headers);
    const session = token ? await validateSession(db, token) : null;
    if (session?.user.kind !== 'human') return null;
    return Date.now() - session.createdAt.getTime() < freshFor ? session : null;
  }

  return new Hono()
    .get('/', async (c) => {
      const challenge = Challenge.safeParse(c.req.query('challenge'));
      if (!challenge.success) return c.text('Signing in from the app needs a challenge', 400);
      const session = await freshSession(c.req.raw.headers);
      if (!session) {
        const back = `/auth/mobile?${new URLSearchParams({ challenge: challenge.data }).toString()}`;
        return c.redirect(`/sign-in?${new URLSearchParams({ redirect: back }).toString()}`);
      }
      const code = await issueAppCode(db, session.user.id, challenge.data);
      await revocations.endSessions(await deleteSessions(db, eq(sessions.id, session.sessionId)));
      c.header('Set-Cookie', sessionCookie.clear(secureCookies));
      return c.redirect(appReturn({ code }));
    })
    .post('/', bodyLimit({ maxSize: maxBodySize }), async (c) => {
      const input = await parseJson(c, AppRedemption);
      if (!input.success) return invalidInput(c, input.error);
      const userId = await redeemAppCode(db, input.data.code, input.data.verifier);
      if (!userId) return c.json({ error: 'invalid_code' }, 400);
      const [user] = await db
        .select({ id: users.id, name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, userId));
      if (!user) return c.json({ error: 'invalid_code' }, 400);
      const { token, expiresAt } = await createSession(db, user.id, {
        userAgent: c.req.header('user-agent'),
        prefix: appSessionPrefix,
      });
      return c.json({ token, expiresAt: expiresAt.toISOString(), user }, 201);
    });
}
