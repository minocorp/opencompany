import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull, lte, notExists } from 'drizzle-orm';
import { z } from 'zod';
import { oauthClients, oauthConnections, oauthTokens, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { hostOf, isDocumentId } from './oauth-clients.ts';
import { generateToken, hashToken } from './token.ts';

/**
 * An app connected with OAuth acts as the person who approved it, with everything they can do,
 * or only reading. Codes live a minute, access tokens an hour, and refresh tokens 30 days from
 * their last use; each refresh replaces the refresh token.
 */
const codeLifetime = 60_000;
const accessLifetime = 60 * 60_000;
const refreshLifetime = 30 * 24 * 60 * 60_000;
const seenEvery = 60 * 60_000;

const accessPrefix = 'oca_';
const refreshPrefix = 'ocr_';

export const isAccessToken = (token: string) => token.startsWith(accessPrefix);

const scopeOf = (write: boolean) => (write ? 'read write' : 'read');

type Connection = typeof oauthConnections.$inferSelect;

export const ConnectedApp = z.object({
  id: z.uuid(),
  name: z.string(),
  host: z.string(),
  verified: z.boolean(),
  write: z.boolean(),
  lastUsedAt: z.date().nullable(),
  createdAt: z.date(),
});

export async function approve(
  db: Database,
  grant: {
    userId: string;
    clientId: string;
    write: boolean;
    challenge: string;
    redirectUri: string;
  },
) {
  return db.transaction(async (tx) => {
    const [connection] = await tx
      .insert(oauthConnections)
      .values({ userId: grant.userId, clientId: grant.clientId, write: grant.write })
      .onConflictDoUpdate({
        target: [oauthConnections.userId, oauthConnections.clientId],
        set: { write: grant.write },
      })
      .returning({ id: oauthConnections.id });
    const code = generateToken();
    await tx.insert(oauthTokens).values({
      tokenHash: hashToken(code),
      kind: 'code',
      connectionId: connection!.id,
      family: randomUUID(),
      challenge: grant.challenge,
      redirectUri: grant.redirectUri,
      expiresAt: new Date(Date.now() + codeLifetime),
    });
    return code;
  });
}

export async function redeemCode(
  db: Database,
  given: { code: string; clientId: string; redirectUri: string; verifier: string },
) {
  return db.transaction((tx) => redeem(tx, given));
}

async function redeem(
  db: Database,
  given: { code: string; clientId: string; redirectUri: string; verifier: string },
) {
  const [issued] = await db
    .delete(oauthTokens)
    .where(
      and(
        eq(oauthTokens.tokenHash, hashToken(given.code)),
        eq(oauthTokens.kind, 'code'),
        gt(oauthTokens.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!issued) return null;
  const connection = await connectionOf(db, issued.connectionId);
  if (
    !connection ||
    connection.clientId !== given.clientId ||
    issued.redirectUri !== given.redirectUri ||
    !verifies(issued.challenge ?? '', given.verifier)
  )
    return null;
  return issue(db, connection, issued.family);
}

export async function refresh(db: Database, given: { token: string; clientId: string }) {
  const tokenHash = hashToken(given.token);
  const [spent] = await db
    .update(oauthTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(oauthTokens.tokenHash, tokenHash),
        eq(oauthTokens.kind, 'refresh'),
        isNull(oauthTokens.usedAt),
        gt(oauthTokens.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!spent) {
    await revokeFamilyOf(db, tokenHash);
    return null;
  }
  const connection = await connectionOf(db, spent.connectionId);
  if (!connection || connection.clientId !== given.clientId) return null;
  return issue(db, connection, spent.family);
}

/** RFC 7009: ends the token and everything issued with it. */
export async function revoke(db: Database, token: string) {
  await revokeFamilyOf(db, hashToken(token));
}

export async function validateAccessToken(db: Database, token: string) {
  const [row] = await db
    .select({ user: users, connection: oauthConnections })
    .from(oauthTokens)
    .innerJoin(oauthConnections, eq(oauthConnections.id, oauthTokens.connectionId))
    .innerJoin(users, eq(users.id, oauthConnections.userId))
    .where(
      and(
        eq(oauthTokens.tokenHash, hashToken(token)),
        eq(oauthTokens.kind, 'access'),
        gt(oauthTokens.expiresAt, new Date()),
      ),
    );
  if (!row) return null;
  const now = Date.now();
  if (!row.connection.lastUsedAt || now - row.connection.lastUsedAt.getTime() > seenEvery)
    await db
      .update(oauthConnections)
      .set({ lastUsedAt: new Date(now) })
      .where(eq(oauthConnections.id, row.connection.id));
  return row;
}

export async function listConnections(db: Database, userId: string) {
  const rows = await db
    .select({ connection: oauthConnections, client: oauthClients })
    .from(oauthConnections)
    .innerJoin(oauthClients, eq(oauthClients.id, oauthConnections.clientId))
    .where(eq(oauthConnections.userId, userId))
    .orderBy(desc(oauthConnections.createdAt));
  return rows.map(({ connection, client }) => ({
    id: connection.id,
    name: client.name,
    host: hostOf(client),
    verified: isDocumentId(client.id),
    write: connection.write,
    lastUsedAt: connection.lastUsedAt,
    createdAt: connection.createdAt,
  }));
}

export async function disconnect(db: Database, userId: string, connectionId: string) {
  const deleted = await db
    .delete(oauthConnections)
    .where(and(eq(oauthConnections.id, connectionId), eq(oauthConnections.userId, userId)))
    .returning({ id: oauthConnections.id });
  return deleted.length > 0;
}

/** Drops expired tokens, then connections with nothing left, so the list shows live apps only. */
export async function purgeExpiredTokens(db: Database) {
  await db.delete(oauthTokens).where(lte(oauthTokens.expiresAt, new Date()));
  await db
    .delete(oauthConnections)
    .where(
      notExists(
        db
          .select({ id: oauthTokens.id })
          .from(oauthTokens)
          .where(eq(oauthTokens.connectionId, oauthConnections.id)),
      ),
    );
}

async function connectionOf(db: Database, id: string) {
  const [connection] = await db.select().from(oauthConnections).where(eq(oauthConnections.id, id));
  return connection ?? null;
}

async function issue(db: Database, connection: Connection, family: string) {
  const access = generateToken(accessPrefix);
  const renewal = generateToken(refreshPrefix);
  const now = Date.now();
  await db.insert(oauthTokens).values([
    {
      tokenHash: hashToken(access),
      kind: 'access',
      connectionId: connection.id,
      family,
      expiresAt: new Date(now + accessLifetime),
    },
    {
      tokenHash: hashToken(renewal),
      kind: 'refresh',
      connectionId: connection.id,
      family,
      expiresAt: new Date(now + refreshLifetime),
    },
  ]);
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: accessLifetime / 1000,
    refresh_token: renewal,
    scope: scopeOf(connection.write),
  };
}

async function revokeFamilyOf(db: Database, tokenHash: string) {
  const [token] = await db
    .select({ family: oauthTokens.family })
    .from(oauthTokens)
    .where(eq(oauthTokens.tokenHash, tokenHash));
  if (token) await db.delete(oauthTokens).where(eq(oauthTokens.family, token.family));
}

function verifies(challenge: string, verifier: string) {
  const expected = Buffer.from(challenge);
  const actual = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
