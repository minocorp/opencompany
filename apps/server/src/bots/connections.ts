import { randomUUID } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { botCalls, type JsonObject } from '@opencompany/db/schema';
import { closeCodes, ClientFrame, protocolVersion } from '@opencompany/protocol/gateway';
import type { Live } from '../live/live.ts';
import { touchRuns } from '../modules/runs/model.ts';
import type { Calls } from './calls.ts';
import type { Delivery } from './delivery.ts';
import type { Observer } from './observe.ts';
import * as queue from './queue.ts';
import * as registry from './registry.ts';
import { send, type Connection, type Shared, type Socket } from './shared.ts';

const maxConnections = 10;

export function createConnections(
  shared: Shared,
  live: Live,
  { kick, failed }: Delivery,
  { startCursor, observe, releaseCursor }: Observer,
  { sendCall, settle }: Calls,
) {
  const { db, logger, safely, connections, observers, observedAcks, endRun } = shared;

  function closeRevoked(botId: string, keyId: string | null) {
    for (const connection of connections.get(botId) ?? [])
      if (keyId === null || connection.keyId === keyId)
        connection.socket.close(
          keyId ? closeCodes.unauthorized : closeCodes.removed,
          keyId ? 'Key revoked' : 'Bot removed',
        );
  }

  function cancelLocally(botId: string, runId: string) {
    for (const connection of connections.get(botId) ?? [])
      for (const [id, entry] of connection.inFlight)
        if (entry.runId === runId) send(connection, { op: 'cancel', id, runId });
  }

  async function handle(connection: Connection, frame: ClientFrame) {
    switch (frame.op) {
      case 'start': {
        if (connection.started) return;
        connection.started = true;
        connection.maxInFlight = frame.maxInFlight;
        connection.types = frame.types ? new Set(frame.types) : null;
        connection.observer = safely(observe(connection), 'bot observer failed');
        kick(connection.botId);
        if (connections.get(connection.botId)?.has(connection))
          await registry
            .register(db, [connection])
            .catch((error: unknown) =>
              logger.warn(
                { err: error, botId: connection.botId },
                'bot connection failed to register',
              ),
            );
        for (const call of await db
          .select({ id: botCalls.id })
          .from(botCalls)
          .where(
            and(
              eq(botCalls.botId, connection.botId),
              eq(botCalls.status, 'pending'),
              gt(botCalls.expiresAt, new Date()),
            ),
          ))
          await sendCall(connection.botId, call.id);
        return;
      }
      case 'ack': {
        const entry = connection.inFlight.get(frame.id);
        connection.inFlight.delete(frame.id);
        if (entry?.kind === 'observed')
          observedAcks.get(connection.id)?.(Number(frame.id.slice(4)));
        if (entry?.kind === 'delivery') {
          const done = await queue.complete(db, frame.id, connection.id);
          await endRun(done?.runId ?? null, 'completed');
        }
        kick(connection.botId);
        observers.get(connection.id)?.();
        return;
      }
      case 'nack': {
        const entry = connection.inFlight.get(frame.id);
        connection.inFlight.delete(frame.id);
        if (entry?.kind === 'observed')
          observedAcks.get(connection.id)?.(Number(frame.id.slice(4)));
        if (entry?.kind === 'delivery')
          await failed(
            await queue.fail(
              db,
              frame.id,
              connection.id,
              'The bot reported a failure',
              frame.retry,
            ),
          );
        kick(connection.botId);
        observers.get(connection.id)?.();
        return;
      }
      case 'extend': {
        const entry = connection.inFlight.get(frame.id);
        if (entry?.kind === 'delivery') await queue.extend(db, frame.id, connection.id);
        if (entry?.runId) await touchRuns(db, [entry.runId]);
        return;
      }
      case 'respond': {
        connection.inFlight.delete(frame.id);
        await settle(frame.id, 'completed', frame.result as JsonObject, connection.botId);
        return;
      }
      case 'defer': {
        await settle(frame.id, 'deferred', null, connection.botId);
        return;
      }
    }
  }

  function connectionsOf(botId: string) {
    return [...(connections.get(botId) ?? [])].map((connection) => ({
      id: connection.id,
      started: connection.started,
      inFlight: connection.inFlight.size,
      maxInFlight: connection.maxInFlight,
      observing: connection.observing,
    }));
  }

  async function open(
    bot: { id: string; name: string; workspaceId: string },
    socket: Socket,
    keyId: string | null,
  ) {
    const set = connections.get(bot.id) ?? new Set();
    if (set.size >= maxConnections) {
      socket.close(closeCodes.tooManyConnections, 'Too many connections');
      return null;
    }
    await startCursor(bot.id);
    const presence = await live.connect(bot.workspaceId, bot.id);
    const connection: Connection = {
      id: randomUUID(),
      botId: bot.id,
      workspaceId: bot.workspaceId,
      socket,
      keyId,
      started: false,
      maxInFlight: 10,
      types: null,
      inFlight: new Map(),
      observing: false,
      observer: Promise.resolve(),
      closePresence: presence.close,
    };
    set.add(connection);
    connections.set(bot.id, set);
    send(connection, { op: 'hello', version: protocolVersion, connectionId: connection.id, bot });
    return {
      async message(text: string) {
        let frame: ClientFrame;
        try {
          frame = ClientFrame.parse(JSON.parse(text));
        } catch {
          send(connection, { op: 'error', message: 'Malformed frame' });
          return;
        }
        await handle(connection, frame).catch((error: unknown) => {
          logger.error({ err: error, botId: bot.id }, 'bot frame failed');
        });
      },
      async close() {
        set.delete(connection);
        if (set.size === 0) connections.delete(bot.id);
        connection.observing = false;
        observers.get(connection.id)?.();
        await safely(
          (async () => {
            try {
              await registry.unregister(db, [connection.id]);
              for (const { botId } of await queue.release(db, connection.id)) kick(botId);
              await connection.observer;
              // A lease handed over while this was closing would sit on a dead connection.
              await releaseCursor(connection);
            } finally {
              await connection.closePresence();
            }
          })(),
          'bot connection failed to close',
          { botId: bot.id },
        );
      },
    };
  }

  return { closeRevoked, cancelLocally, connectionsOf, open };
}
