import { and, count, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Database } from '@opencompany/db';
import { invitations, users } from '@opencompany/db/schema';
import { hashToken } from './token.ts';

export async function mayJoin(
  db: Database,
  signUpMode: 'open' | 'invite',
  invitation: string | undefined,
) {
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
