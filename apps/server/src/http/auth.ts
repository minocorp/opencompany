import { Hono, type Context } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '@opencompany/db/schema';
import { sessionCookie } from '../auth/cookie.ts';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import { createSession, deleteSession, guestLifetime } from '../auth/sessions.ts';
import { generateToken } from '../auth/token.ts';
import type { Services } from '../services.ts';

const Email = z.email().trim().toLowerCase();
const Password = z.string().min(10).max(256);

const SignUp = z.object({
  name: z.string().trim().min(1).max(100),
  email: Email,
  password: Password,
});
const SignIn = z.object({ email: Email, password: z.string().max(256) });
const Guest = z.object({ name: z.string().trim().min(1).max(60) });

export function auth({ db, secureCookies }: Services) {
  const decoyHash = hashPassword(generateToken());

  async function startSession(c: Context, userId: string, duration?: number) {
    const { token, expiresAt } = await createSession(db, userId, {
      userAgent: c.req.header('user-agent'),
      ...(duration !== undefined && { duration }),
    });
    return { 'Set-Cookie': sessionCookie.set(token, expiresAt, secureCookies) };
  }

  return new Hono()
    .post('/sign-up', async (c) => {
      const input = SignUp.safeParse(await c.req.json().catch(() => null));
      if (!input.success)
        return c.json({ error: 'invalid_input', issues: input.error.issues }, 400);

      const { name, email, password } = input.data;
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
