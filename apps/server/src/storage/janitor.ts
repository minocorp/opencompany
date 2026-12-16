import { and, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { files, messages } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Logger } from '../lib/logger.ts';
import type { Storage } from './index.ts';

const sweepInterval = 60 * 60 * 1000;
const unattachedLifetime = 24 * 60 * 60 * 1000;
const batchSize = 100;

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

  function sweepSafely() {
    sweep().catch((error: unknown) => logger.warn({ err: error }, 'file cleanup failed'));
  }

  return {
    sweep,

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
