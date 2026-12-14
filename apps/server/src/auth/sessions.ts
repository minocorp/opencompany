import { and, eq, gt } from 'drizzle-orm';
import { sessions, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from './token.ts';

const lifetime = 30 * 24 * 60 * 60 * 1000;
const renewWithin = 15 * 24 * 60 * 60 * 1000;
const seenEvery = 60 * 60 * 1000;

export const guestLifetime = 12 * 60 * 60 * 1000;

export async function createSession(
  db: Database,
  userId: string,
  { duration = lifetime, userAgent }: { duration?: number; userAgent?: string | undefined } = {},
) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + duration);
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    userAgent: userAgent?.slice(0, 500) ?? null,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function validateSession(db: Database, token: string) {
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())));
  if (!row) return null;

  const now = Date.now();
  const renew = row.user.kind !== 'guest' && row.session.expiresAt.getTime() - now < renewWithin;
  const stale = now - row.session.lastSeenAt.getTime() > seenEvery;
  if (renew || stale)
    await db
      .update(sessions)
      .set({
        lastSeenAt: new Date(now),
        ...(renew && { expiresAt: new Date(now + lifetime) }),
      })
      .where(eq(sessions.id, row.session.id));
  return { user: row.user, sessionId: row.session.id };
}

export async function deleteSession(db: Database, token: string) {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}
