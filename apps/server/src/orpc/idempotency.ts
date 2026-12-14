import { createHash } from 'node:crypto';
import { and, eq, lt } from 'drizzle-orm';
import { RPCJsonSerializer, type RPCJsonSerialization } from '@orpc/client';
import { ORPCError } from '@orpc/server';
import { idempotencyKeys, type Json } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

const keepFor = 24 * 60 * 60 * 1000;
const serializer = new RPCJsonSerializer();

export const idempotencyHeader = 'idempotency-key';

const hashOf = (input: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(serializer.serializeJson(input)))
    .digest('base64url');

type Request = { actorId: string; key: string; procedure: string; input: unknown };

export async function claimIdempotencyKey(db: Database, request: Request) {
  const inputHash = hashOf(request.input);
  const row = {
    actorId: request.actorId,
    key: request.key,
    procedure: request.procedure,
    inputHash,
  };
  const [claimed] = await db.insert(idempotencyKeys).values(row).onConflictDoNothing().returning({
    key: idempotencyKeys.key,
  });
  if (claimed) return { replay: false as const };
  const where = and(
    eq(idempotencyKeys.actorId, request.actorId),
    eq(idempotencyKeys.key, request.key),
  );
  const [stale] = await db
    .update(idempotencyKeys)
    .set({ ...row, output: null, completedAt: null, createdAt: new Date() })
    .where(and(where, lt(idempotencyKeys.createdAt, new Date(Date.now() - keepFor))))
    .returning({ key: idempotencyKeys.key });
  if (stale) return { replay: false as const };
  const [existing] = await db.select().from(idempotencyKeys).where(where);
  if (!existing) throw new ORPCError('CONFLICT', { message: 'Try again' });
  if (existing.procedure !== request.procedure || existing.inputHash !== inputHash)
    throw new ORPCError('UNPROCESSABLE_CONTENT', {
      message: 'This Idempotency-Key was used for a different request',
    });
  if (!existing.completedAt)
    throw new ORPCError('CONFLICT', {
      message: 'A request with this Idempotency-Key is still running',
    });
  const stored = existing.output as { json: Json; meta: Json };
  return {
    replay: true as const,
    output: serializer.deserializeJson({
      json: stored.json,
      meta: stored.meta,
    } as RPCJsonSerialization),
  };
}

export async function completeIdempotencyKey(
  db: Database,
  actorId: string,
  key: string,
  output: unknown,
) {
  const serialized = serializer.serializeJson(output);
  if (serialized.blobs?.length) return releaseIdempotencyKey(db, actorId, key);
  await db
    .update(idempotencyKeys)
    .set({
      output: { json: serialized.json as Json, meta: (serialized.meta ?? []) as Json },
      completedAt: new Date(),
    })
    .where(and(eq(idempotencyKeys.actorId, actorId), eq(idempotencyKeys.key, key)));
}

export async function releaseIdempotencyKey(db: Database, actorId: string, key: string) {
  await db
    .delete(idempotencyKeys)
    .where(and(eq(idempotencyKeys.actorId, actorId), eq(idempotencyKeys.key, key)));
}

export async function purgeIdempotencyKeys(db: Database) {
  await db
    .delete(idempotencyKeys)
    .where(lt(idempotencyKeys.createdAt, new Date(Date.now() - keepFor)));
}
