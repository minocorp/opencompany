import { and, eq, gt } from 'drizzle-orm';
import { sessions, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from './token.ts';

const lifetime = 30 * 24 * 60 * 60 * 1000;
const renewWithin = 15 * 24 * 60 * 60 * 1000;

export const guestLifetime = 12 * 60 * 60 * 1000;

export async function createSession(db: Database, userId: string, duration = lifetime) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + duration);
  await db.insert(sessions).values({ userId, tokenHash: hashToken(token), expiresAt });
  return { token, expiresAt };
}

export async function validateSession(db: Database, token: string) {
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())));
  if (!row) return null;

  if (row.user.kind !== 'guest' && row.session.expiresAt.getTime() - Date.now() < renewWithin) {
    const expiresAt = new Date(Date.now() + lifetime);
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, row.session.id));
  }
  return row.user;
}

export async function deleteSession(db: Database, token: string) {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}
