import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { eventSequences, events } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Broker } from './broker.ts';
import { Event, type EventPayload } from './types.ts';

export type Emit = (workspaceId: string, event: EventPayload) => void;

export type EventLog = ReturnType<typeof createEventLog>;

const pageSize = 100;

export function createEventLog(db: Database, broker: Broker) {
  async function read(workspaceId: string, after: number, limit = pageSize) {
    const rows = await db
      .select({
        seq: events.seq,
        type: events.type,
        actorId: events.actorId,
        data: events.data,
        createdAt: events.createdAt,
      })
      .from(events)
      .where(and(eq(events.workspaceId, workspaceId), gt(events.seq, after)))
      .orderBy(asc(events.seq))
      .limit(limit);
    return rows.map((row) => Event.parse(row));
  }

  async function head(workspaceId: string) {
    const [sequence] = await db
      .select({ lastSeq: eventSequences.lastSeq })
      .from(eventSequences)
      .where(eq(eventSequences.workspaceId, workspaceId));
    return sequence?.lastSeq ?? 0;
  }

  return {
    read,

    async write<T>(actorId: string | null, work: (tx: Database, emit: Emit) => Promise<T>) {
      const committed = new Map<string, number>();
      const result = await db.transaction(async (tx) => {
        const pending: [string, EventPayload][] = [];
        const value = await work(tx, (workspaceId, event) => pending.push([workspaceId, event]));
        pending.sort(([a], [b]) => a.localeCompare(b));
        for (const [workspaceId, event] of pending) {
          committed.set(workspaceId, await append(tx, workspaceId, actorId, event));
        }
        return value;
      });
      for (const [workspaceId, seq] of committed) broker.publish(workspaceId, seq);
      return result;
    },

    async *follow(options: {
      workspaceId: string;
      after: number | undefined;
      signal: AbortSignal | undefined;
      authorize: () => Promise<void>;
    }) {
      const { workspaceId, signal, authorize } = options;
      let closed = signal?.aborted ?? false;
      let pending = true;
      let wake: (() => void) | undefined;

      const stopWatching = broker.watch(workspaceId, {
        advance() {
          pending = true;
          wake?.();
        },
        close() {
          closed = true;
          wake?.();
        },
      });
      const abort = () => {
        closed = true;
        wake?.();
      };
      signal?.addEventListener('abort', abort, { once: true });

      try {
        let cursor = options.after ?? (await head(workspaceId));
        while (!closed) {
          if (!pending) await new Promise<void>((resolve) => (wake = resolve));
          wake = undefined;
          pending = false;
          if (closed) break;

          await authorize();
          for (
            let page = await read(workspaceId, cursor);
            page.length > 0;
            page = await read(workspaceId, cursor)
          ) {
            for (const event of page) {
              yield event;
              cursor = event.seq;
            }
            if (page.length < pageSize) break;
          }
        }
      } finally {
        stopWatching();
        signal?.removeEventListener('abort', abort);
      }
    },
  };
}

async function append(
  tx: Database,
  workspaceId: string,
  actorId: string | null,
  event: EventPayload,
) {
  const [sequence] = await tx
    .insert(eventSequences)
    .values({ workspaceId, lastSeq: 1 })
    .onConflictDoUpdate({
      target: eventSequences.workspaceId,
      set: { lastSeq: sql`${eventSequences.lastSeq} + 1` },
    })
    .returning({ seq: eventSequences.lastSeq });
  await tx
    .insert(events)
    .values({ workspaceId, seq: sequence!.seq, actorId, type: event.type, data: event.data });
  return sequence!.seq;
}
