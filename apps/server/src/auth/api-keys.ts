import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { apiKeys, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from './token.ts';

const prefix = 'oc_';

const seenEvery = 60 * 60_000;

export const ApiKey = z.object({
  id: z.uuid(),
  name: z.string(),
  preview: z.string(),
  lastUsedAt: z.date().nullable(),
  createdAt: z.date(),
});

export const CreatedApiKey = ApiKey.omit({ lastUsedAt: true }).extend({ token: z.string() });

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

export function listApiKeys(db: Database, userId: string) {
  return db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      preview: apiKeys.preview,
      lastUsedAt: apiKeys.lastUsedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId))
    .orderBy(desc(apiKeys.createdAt));
}

export async function revokeApiKey(db: Database, userId: string, keyId: string) {
  const deleted = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, userId)))
    .returning({ id: apiKeys.id });
  return deleted.length > 0;
}

export async function validateApiKey(db: Database, token: string) {
  const [row] = await db
    .select({ id: apiKeys.id, lastUsedAt: apiKeys.lastUsedAt, user: users })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.userId))
    .where(eq(apiKeys.tokenHash, hashToken(token)));
  if (!row) return null;

  const now = Date.now();
  if (!row.lastUsedAt || now - row.lastUsedAt.getTime() > seenEvery)
    await db
      .update(apiKeys)
      .set({ lastUsedAt: new Date(now) })
      .where(eq(apiKeys.id, row.id));
  return row;
}
