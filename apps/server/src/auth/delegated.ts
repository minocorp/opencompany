import { and, eq, gt, lte } from 'drizzle-orm';
import { delegatedTokens, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from './token.ts';

const prefix = 'ocd_';
const lifetime = 15 * 60_000;

export const isDelegatedToken = (token: string) => token.startsWith(prefix);

export async function createDelegatedToken(
  db: Database,
  grant: { botId: string; userId: string; scopes: string[] },
) {
  const token = generateToken(prefix);
  await db.insert(delegatedTokens).values({
    ...grant,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + lifetime),
  });
  return token;
}

export async function validateDelegatedToken(db: Database, token: string) {
  const [row] = await db
    .select({ user: users, botId: delegatedTokens.botId, scopes: delegatedTokens.scopes })
    .from(delegatedTokens)
    .innerJoin(users, eq(users.id, delegatedTokens.userId))
    .where(
      and(
        eq(delegatedTokens.tokenHash, hashToken(token)),
        gt(delegatedTokens.expiresAt, new Date()),
      ),
    );
  return row ?? null;
}

export async function purgeDelegatedTokens(db: Database) {
  await db.delete(delegatedTokens).where(lte(delegatedTokens.expiresAt, new Date()));
}
