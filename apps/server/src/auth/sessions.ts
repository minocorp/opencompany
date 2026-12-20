import { and, eq, gt, type SQL } from 'drizzle-orm';
import { sessions, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from './token.ts';

const lifetime = 30 * 24 * 60 * 60 * 1000;
const renewWithin = 15 * 24 * 60 * 60 * 1000;
const seenEvery = 60 * 60 * 1000;

export const guestLifetime = 12 * 60 * 60 * 1000;

export const appSessionPrefix = 'ocs_';

export async function createSession(
  db: Database,
  userId: string,
  {
    duration = lifetime,
    userAgent,
    prefix = '',
  }: { duration?: number; userAgent?: string | undefined; prefix?: string } = {},
) {
  const token = generateToken(prefix);
  const expiresAt = new Date(Date.now() + duration);
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    userAgent: userAgent?.slice(0, 500) ?? null,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function validateSession(db: Database, token: string, { renew = false } = {}) {
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())));
  if (!row) return null;

  const now = Date.now();
  const renewed =
    renew && row.user.kind !== 'guest' && row.session.expiresAt.getTime() - now < renewWithin
      ? new Date(now + lifetime)
      : null;
  const stale = now - row.session.lastSeenAt.getTime() > seenEvery;
  if (renewed || stale)
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(now), ...(renewed && { expiresAt: renewed }) })
      .where(eq(sessions.id, row.session.id));
  return {
    user: row.user,
    sessionId: row.session.id,
    createdAt: row.session.createdAt,
    renewed,
  };
}

/** Returns the ids it deleted, so their open streams can be ended once this commits. */
export async function deleteSessions(db: Database, where: SQL | undefined) {
  const deleted = await db.delete(sessions).where(where).returning({ id: sessions.id });
  return deleted.map(({ id }) => id);
}

export function deleteSession(db: Database, token: string) {
  return deleteSessions(db, eq(sessions.tokenHash, hashToken(token)));
}
