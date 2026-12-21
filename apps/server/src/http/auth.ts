import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { and, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { oauthConnections, passwordResets, sessions, users } from '@opencompany/db/schema';
import { sessionCookie } from '../auth/cookie.ts';
import { bearerToken } from '../auth/actor.ts';
import { AppRedemption, redeemAppCode } from '../auth/app-sign-in.ts';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import { mayJoin } from '../auth/join.ts';
import {
  appSessionPrefix,
  deleteSession,
  deleteSessions,
  guestLifetime,
} from '../auth/sessions.ts';
import { generateToken, hashToken } from '../auth/token.ts';
import { PersonName } from '../lib/text.ts';
import { passwordResetMail } from '../mail/templates.ts';
import type { Services } from '../services.ts';
import { invalidInput, parseJson } from './json.ts';
import { startSession } from './start-session.ts';

const Email = z.email().trim().toLowerCase();
const Password = z.string().min(10).max(256);

const SignUp = z.object({
  name: PersonName,
  email: Email,
  password: Password,
  invitation: z.string().max(200).optional(),
});
const SignIn = z.object({ email: Email, password: z.string().max(256) });
const Guest = z.object({ name: PersonName });
const ResetRequest = z.object({ email: Email });
const Reset = z.object({ token: z.string().min(1).max(200), password: Password });

const resetLifetime = 60 * 60 * 1000;
const resetCooldown = 60 * 1000;
const maxBodySize = 64 * 1024;

export function auth(services: Services) {
  const {
    db,
    secureCookies,
    mailer,
    signUpMode,
    publicUrl,
    logger,
    google,
    revocations,
    maxUploadBytes,
  } = services;
  const decoyHash = hashPassword(generateToken());

  async function createReset(email: string) {
    const [user] = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(eq(users.email, email), eq(users.kind, 'human')));
    if (!user) return null;
    const [recent] = await db
      .select({ id: passwordResets.id })
      .from(passwordResets)
      .where(
        and(
          eq(passwordResets.userId, user.id),
          gt(passwordResets.createdAt, new Date(Date.now() - resetCooldown)),
        ),
      );
    if (recent) return null;
    const token = generateToken();
    await db.insert(passwordResets).values({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + resetLifetime),
    });
    const url = new URL('/reset-password', publicUrl);
    url.searchParams.set('token', token);
    return passwordResetMail({ name: user.name, url: url.href });
  }

  return new Hono()
    .use(bodyLimit({ maxSize: maxBodySize }))
    .get('/options', (c) =>
      c.json({
        signUp: signUpMode,
        passwordReset: mailer !== null,
        google: google !== null,
        mobile: true,
        maxUploadBytes,
        pageEditor: 1,
      }),
    )
    .post('/sign-up', async (c) => {
      const input = await parseJson(c, SignUp);
      if (!input.success) return invalidInput(c, input.error);

      const { name, email, password, invitation } = input.data;
      if (!(await mayJoin(db, signUpMode, invitation)))
        return c.json({ error: 'invitation_required' }, 403);
      const [user] = await db
        .insert(users)
        .values({ kind: 'human', name, email, passwordHash: await hashPassword(password) })
        .onConflictDoNothing()
        .returning({ id: users.id, name: users.name, email: users.email });
      if (!user) return c.json({ error: 'email_taken' }, 409);

      return c.json(user, 201, await startSession(services, c, user.id));
    })
    .post('/sign-in', async (c) => {
      const input = await parseJson(c, SignIn);
      if (!input.success) return invalidInput(c, input.error);

      const [user] = await db.select().from(users).where(eq(users.email, input.data.email));
      const valid = await verifyPassword(
        input.data.password,
        user?.passwordHash ?? (await decoyHash),
      );
      if (!user || !valid) return c.json({ error: 'invalid_credentials' }, 401);

      return c.json(
        { id: user.id, name: user.name, email: user.email },
        200,
        await startSession(services, c, user.id),
      );
    })
    .post('/password-reset', async (c) => {
      const input = await parseJson(c, ResetRequest);
      if (!input.success) return invalidInput(c, input.error);
      if (!mailer) return c.json({ error: 'unavailable' }, 404);
      const mail = await createReset(input.data.email);
      if (mail)
        void mailer
          .send({ to: input.data.email, ...mail })
          .catch((error: unknown) => logger.error({ err: error }, 'password reset mail failed'));
      return c.body(null, 204);
    })
    .post('/password-reset/confirm', async (c) => {
      const input = await parseJson(c, Reset);
      if (!input.success) return invalidInput(c, input.error);

      const passwordHash = await hashPassword(input.data.password);
      const confirmed = await db.transaction(async (tx) => {
        const [reset] = await tx
          .delete(passwordResets)
          .where(
            and(
              eq(passwordResets.tokenHash, hashToken(input.data.token)),
              gt(passwordResets.expiresAt, new Date()),
            ),
          )
          .returning({ userId: passwordResets.userId });
        if (!reset) return null;
        await tx
          .update(users)
          .set({ passwordHash, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` })
          .where(eq(users.id, reset.userId));
        await tx.delete(passwordResets).where(eq(passwordResets.userId, reset.userId));
        const ended = await deleteSessions(tx, eq(sessions.userId, reset.userId));
        await tx.delete(oauthConnections).where(eq(oauthConnections.userId, reset.userId));
        return { userId: reset.userId, ended };
      });
      if (!confirmed) return c.json({ error: 'invalid_token' }, 400);
      await revocations.endSessions(confirmed.ended);
      return c.body(null, 204, await startSession(services, c, confirmed.userId));
    })
    .post('/desktop', async (c) => {
      const input = await parseJson(c, AppRedemption);
      if (!input.success) return invalidInput(c, input.error);
      const userId = await redeemAppCode(db, input.data.code, input.data.verifier);
      if (!userId) return c.json({ error: 'invalid_code' }, 400);
      return c.body(null, 204, await startSession(services, c, userId));
    })
    .post('/guest', async (c) => {
      const input = await parseJson(c, Guest);
      if (!input.success) return invalidInput(c, input.error);

      const [guest] = await db
        .insert(users)
        .values({ kind: 'guest', name: input.data.name })
        .returning({ id: users.id, name: users.name });
      return c.json(guest!, 201, await startSession(services, c, guest!.id, guestLifetime));
    })
    .post('/sign-out', async (c) => {
      const bearer = bearerToken(c.req.raw.headers);
      const token = bearer?.startsWith(appSessionPrefix)
        ? bearer
        : sessionCookie.read(c.req.raw.headers);
      if (token) await revocations.endSessions(await deleteSession(db, token));
      return c.body(null, 204, { 'Set-Cookie': sessionCookie.clear(secureCookies) });
    });
}
