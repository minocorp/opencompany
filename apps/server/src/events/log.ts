import { and, asc, eq, exists, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { channels, eventSequences, events, messages } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { visibleTo as channelVisibleTo } from '../modules/channels/access.ts';
import { messageColumns, type Message } from '../modules/messages/model.ts';
import type { Signals } from '../live/live.ts';
import type { Broker } from './broker.ts';
import { Event, EventPayload } from './types.ts';

type Scope = { channelId?: string; recipientId?: string };

export type Emit = (workspaceId: string, event: EventPayload, scope?: Scope) => void;

type Pending = { workspaceId: string; event: EventPayload; scope: Scope };

export type EventLog = ReturnType<typeof createEventLog>;

const pageSize = 100;

export function createEventLog(db: Database, broker: Broker) {
  function visibleTo(userId: string) {
    return and(
      or(isNull(events.recipientId), eq(events.recipientId, userId)),
      or(
        isNull(events.channelId),
        exists(
          db
            .select({ id: channels.id })
            .from(channels)
            .where(and(eq(channels.id, events.channelId), channelVisibleTo(userId))),
        ),
      ),
    );
  }

  async function hydrate(messageIds: string[]) {
    if (messageIds.length === 0) return new Map<string, Message>();
    const rows = await db
      .select(messageColumns)
      .from(messages)
      .where(inArray(messages.id, messageIds));
    return new Map(rows.map((message) => [message.id, message]));
  }

  async function read(workspaceId: string, viewerId: string, after: number, limit = pageSize) {
    const rows = await db
      .select({
        seq: events.seq,
        type: events.type,
        actorId: events.actorId,
        data: events.data,
        createdAt: events.createdAt,
      })
      .from(events)
      .where(and(eq(events.workspaceId, workspaceId), gt(events.seq, after), visibleTo(viewerId)))
      .orderBy(asc(events.seq))
      .limit(limit);

    const stored = rows.map((row) => ({ ...row, payload: EventPayload.parse(row) }));
    const aboutMessage = (type: string) =>
      type.startsWith('message.') || type.startsWith('reaction.');
    const messagesById = await hydrate(
      stored.flatMap(({ payload }) => (aboutMessage(payload.type) ? [messageIdOf(payload)] : [])),
    );

    return stored.map(({ payload, ...row }) => {
      if (!aboutMessage(payload.type)) return Event.parse(row);
      const { messageId: _messageId, ...rest } = payload.data as { messageId: string };
      return Event.parse({
        ...row,
        data: { ...rest, message: messagesById.get(messageIdOf(payload)) },
      });
    });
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
        const pending: Pending[] = [];
        const value = await work(tx, (workspaceId, event, scope = {}) =>
          pending.push({ workspaceId, event, scope }),
        );
        pending.sort((a, b) => a.workspaceId.localeCompare(b.workspaceId));
        for (const entry of pending) {
          committed.set(entry.workspaceId, await append(tx, actorId, entry));
        }
        return value;
      });
      for (const [workspaceId, seq] of committed) broker.publish(workspaceId, seq);
      return result;
    },

    async *follow(options: {
      workspaceId: string;
      viewerId: string;
      after: number | undefined;
      signal: AbortSignal | undefined;
      authorize: () => Promise<void>;
      signals?: Signals;
    }) {
      const { workspaceId, viewerId, signal, authorize, signals } = options;
      let closed = signal?.aborted ?? false;
      let pending = true;
      let signalled = signals !== undefined;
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
      const stopSignals = signals?.listen(() => {
        signalled = true;
        wake?.();
      });

      try {
        let cursor = options.after ?? (await head(workspaceId));
        while (!closed) {
          if (!pending && !signalled) await new Promise<void>((resolve) => (wake = resolve));
          wake = undefined;
          if (closed) break;
          if (signalled) {
            signalled = false;
            yield* signals!.take();
          }
          if (!pending) continue;
          pending = false;

          let page: Event[];
          do {
            page = await read(workspaceId, viewerId, cursor);
            if (page.length === 0) break;
            await authorize();
            for (const event of page) {
              yield event;
              cursor = event.seq;
              if (closed) break;
            }
          } while (page.length === pageSize && !closed);
        }
      } finally {
        stopSignals?.();
        stopWatching();
        signal?.removeEventListener('abort', abort);
      }
    },
  };
}

/** Drops the old and new values that update events kept about something now deleted. */
export function forgetChanges(
  tx: Database,
  workspaceId: string,
  type: EventPayload['type'],
  subject: Record<string, string>,
) {
  return tx
    .update(events)
    .set({ data: sql`${events.data} - 'changes'` })
    .where(
      and(
        eq(events.workspaceId, workspaceId),
        eq(events.type, type),
        sql`${events.data} @> ${JSON.stringify(subject)}::jsonb`,
      ),
    );
}

async function append(
  tx: Database,
  actorId: string | null,
  { workspaceId, event, scope }: Pending,
) {
  const [sequence] = await tx
    .insert(eventSequences)
    .values({ workspaceId, lastSeq: 1 })
    .onConflictDoUpdate({
      target: eventSequences.workspaceId,
      set: { lastSeq: sql`${eventSequences.lastSeq} + 1` },
    })
    .returning({ seq: eventSequences.lastSeq });
  await tx.insert(events).values({
    workspaceId,
    seq: sequence!.seq,
    actorId,
    channelId: scope.channelId,
    recipientId: scope.recipientId,
    type: event.type,
    data: event.data,
  });
  return sequence!.seq;
}

function messageIdOf(payload: EventPayload) {
  return (payload.data as { messageId: string }).messageId;
}
