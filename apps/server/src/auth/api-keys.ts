import { eq } from 'drizzle-orm';
import { apiKeys, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from './token.ts';

const prefix = 'oc_';

export async function createApiKey(db: Database, userId: string, name: string) {
  const token = generateToken(prefix);
  const [key] = await db
    .insert(apiKeys)
    .values({ userId, name, preview: `${token.slice(0, 7)}…`, tokenHash: hashToken(token) })
    .returning({
      id: apiKeys.id,
      name: apiKeys.name,
      preview: apiKeys.preview,
      createdAt: apiKeys.createdAt,
    });
  return { ...key!, token };
}

export async function validateApiKey(db: Database, token: string) {
  const [row] = await db
    .select({ id: apiKeys.id, user: users })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.userId))
    .where(eq(apiKeys.tokenHash, hashToken(token)));
  if (!row) return null;

  await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));
  return row.user;
}
