import { and, eq, inArray, isNotNull, isNull, lt, lte, notExists, or } from 'drizzle-orm';
import { events, files, messages, passwordResets, sessions, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { guestLifetime } from '../auth/sessions.ts';
import type { Logger } from '../lib/logger.ts';
import type { Storage } from './index.ts';

const sweepInterval = 60 * 60 * 1000;
const unattachedLifetime = 24 * 60 * 60 * 1000;
const batchSize = 100;
/** Longer than the week a bot can fall behind and still catch up. */
const eventLifetime = 30 * 24 * 60 * 60 * 1000;

export function createJanitor(db: Database, storage: Storage, logger: Logger) {
  let timer: NodeJS.Timeout | undefined;

  function removeBatch(now: Date) {
    return db.transaction(async (tx) => {
      const stale = await tx
        .select({ id: files.id })
        .from(files)
        .leftJoin(messages, eq(messages.id, files.messageId))
        .where(
          or(
            and(
              isNull(files.messageId),
              isNull(files.documentId),
              lt(files.createdAt, new Date(now.getTime() - unattachedLifetime)),
            ),
            isNotNull(messages.deletedAt),
          ),
        )
        .limit(batchSize)
        .for('update', { of: files, skipLocked: true });
      if (stale.length === 0) return 0;

      const ids = stale.map(({ id }) => id);
      for (const id of ids) await storage.delete(id);
      await tx.delete(files).where(inArray(files.id, ids));
      return ids.length;
    });
  }

  async function sweep(now = new Date()) {
    let removed = 0;
    for (let batch = batchSize; batch === batchSize; removed += batch) {
      batch = await removeBatch(now);
    }
    if (removed > 0) logger.info({ removed }, 'removed unused files');
    return removed;
  }

  /** Drops expired sign-ins, guests who can no longer sign in and wrote nothing, and old events. Never audit logs. */
  async function purge(now = new Date()) {
    await db.delete(sessions).where(lte(sessions.expiresAt, now));
    await db.delete(passwordResets).where(lte(passwordResets.expiresAt, now));
    await db
      .delete(users)
      .where(
        and(
          eq(users.kind, 'guest'),
          lt(users.createdAt, new Date(now.getTime() - guestLifetime)),
          notExists(
            db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, users.id)),
          ),
          notExists(
            db.select({ id: messages.id }).from(messages).where(eq(messages.authorId, users.id)),
          ),
        ),
      );
    await db.delete(events).where(lt(events.createdAt, new Date(now.getTime() - eventLifetime)));
  }

  function sweepSafely() {
    sweep().catch((error: unknown) => logger.warn({ err: error }, 'file cleanup failed'));
    purge().catch((error: unknown) => logger.warn({ err: error }, 'cleanup failed'));
  }

  return {
    sweep,
    purge,

    start() {
      timer = setInterval(sweepSafely, sweepInterval);
      timer.unref();
      sweepSafely();
    },

    stop() {
      clearInterval(timer);
    },
  };
}
