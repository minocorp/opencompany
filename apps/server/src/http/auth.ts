import { Hono, type Context } from 'hono';
import { and, count, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { invitations, passwordResets, sessions, users } from '@opencompany/db/schema';
import { sessionCookie } from '../auth/cookie.ts';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import { createSession, deleteSession, guestLifetime } from '../auth/sessions.ts';
import { generateToken, hashToken } from '../auth/token.ts';
import { passwordResetMail } from '../mail/templates.ts';
import type { Services } from '../services.ts';

const Email = z.email().trim().toLowerCase();
const Password = z.string().min(10).max(256);

const SignUp = z.object({
  name: z.string().trim().min(1).max(100),
  email: Email,
  password: Password,
  invitation: z.string().max(200).optional(),
});
const SignIn = z.object({ email: Email, password: z.string().max(256) });
const Guest = z.object({ name: z.string().trim().min(1).max(60) });
const ResetRequest = z.object({ email: Email });
const Reset = z.object({ token: z.string().min(1).max(200), password: Password });

const resetLifetime = 60 * 60 * 1000;
const resetCooldown = 60 * 1000;

export function auth({ db, secureCookies, mailer, signUpMode, publicUrl, logger }: Services) {
  const decoyHash = hashPassword(generateToken());

  async function startSession(c: Context, userId: string, duration?: number) {
    const { token, expiresAt } = await createSession(db, userId, {
      userAgent: c.req.header('user-agent'),
      ...(duration !== undefined && { duration }),
    });
    return { 'Set-Cookie': sessionCookie.set(token, expiresAt, secureCookies) };
  }

  async function mayJoin(invitation: string | undefined) {
    if (signUpMode === 'open') return true;
    if (invitation) {
      const [pending] = await db
        .select({ id: invitations.id })
        .from(invitations)
        .where(
          and(
            eq(invitations.tokenHash, hashToken(invitation)),
            isNull(invitations.acceptedAt),
            gt(invitations.expiresAt, sql`now()`),
          ),
        );
      if (pending) return true;
    }
    const [people] = await db.select({ total: count() }).from(users).where(eq(users.kind, 'human'));
    return people?.total === 0;
  }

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
    .get('/options', (c) => c.json({ signUp: signUpMode, passwordReset: mailer !== null }))
    .post('/sign-up', async (c) => {
      const input = SignUp.safeParse(await c.req.json().catch(() => null));
      if (!input.success)
        return c.json({ error: 'invalid_input', issues: input.error.issues }, 400);

      const { name, email, password, invitation } = input.data;
      if (!(await mayJoin(invitation))) return c.json({ error: 'invitation_required' }, 403);
      const [user] = await db
        .insert(users)
        .values({ kind: 'human', name, email, passwordHash: await hashPassword(password) })
        .onConflictDoNothing()
        .returning({ id: users.id, name: users.name, email: users.email });
      if (!user) return c.json({ error: 'email_taken' }, 409);

      return c.json(user, 201, await startSession(c, user.id));
    })
    .post('/sign-in', async (c) => {
      const input = SignIn.safeParse(await c.req.json().catch(() => null));
      if (!input.success)
        return c.json({ error: 'invalid_input', issues: input.error.issues }, 400);

      const [user] = await db.select().from(users).where(eq(users.email, input.data.email));
      const valid = await verifyPassword(
        input.data.password,
        user?.passwordHash ?? (await decoyHash),
      );
      if (!user || !valid) return c.json({ error: 'invalid_credentials' }, 401);

      return c.json(
        { id: user.id, name: user.name, email: user.email },
        200,
        await startSession(c, user.id),
      );
    })
    .post('/password-reset', async (c) => {
      const input = ResetRequest.safeParse(await c.req.json().catch(() => null));
      if (!input.success)
        return c.json({ error: 'invalid_input', issues: input.error.issues }, 400);
      if (!mailer) return c.json({ error: 'unavailable' }, 404);
      const mail = await createReset(input.data.email);
      if (mail)
        void mailer
          .send({ to: input.data.email, ...mail })
          .catch((error: unknown) => logger.error({ error }, 'password reset mail failed'));
      return c.body(null, 204);
    })
    .post('/password-reset/confirm', async (c) => {
      const input = Reset.safeParse(await c.req.json().catch(() => null));
      if (!input.success)
        return c.json({ error: 'invalid_input', issues: input.error.issues }, 400);

      const passwordHash = await hashPassword(input.data.password);
      const userId = await db.transaction(async (tx) => {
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
        await tx.update(users).set({ passwordHash }).where(eq(users.id, reset.userId));
        await tx.delete(passwordResets).where(eq(passwordResets.userId, reset.userId));
        await tx.delete(sessions).where(eq(sessions.userId, reset.userId));
        return reset.userId;
      });
      if (!userId) return c.json({ error: 'invalid_token' }, 400);
      return c.body(null, 204, await startSession(c, userId));
    })
    .post('/guest', async (c) => {
      const input = Guest.safeParse(await c.req.json().catch(() => null));
      if (!input.success)
        return c.json({ error: 'invalid_input', issues: input.error.issues }, 400);

      const [guest] = await db
        .insert(users)
        .values({ kind: 'guest', name: input.data.name })
        .returning({ id: users.id, name: users.name });
      return c.json(guest!, 201, await startSession(c, guest!.id, guestLifetime));
    })
    .post('/sign-out', async (c) => {
      const token = sessionCookie.read(c.req.raw.headers);
      if (token) await deleteSession(db, token);
      return c.body(null, 204, { 'Set-Cookie': sessionCookie.clear(secureCookies) });
    });
}
