import { and, eq, lt } from 'drizzle-orm';
import { botCalls } from '@opencompany/db/schema';
import { purgeExpiredTokens } from '../auth/oauth.ts';
import { purgeUnusedClients } from '../auth/oauth-clients.ts';
import { purgeIdempotencyKeys } from '../orpc/idempotency.ts';
import {
  abandonCancelled,
  expireWaits,
  interruptStreams,
  stallRuns,
} from '../modules/runs/model.ts';
import { fireDueSchedules } from '../modules/schedules/model.ts';
import type { Calls } from './calls.ts';
import type { Delivery } from './delivery.ts';
import * as queue from './queue.ts';
import type { Shared } from './shared.ts';

export function createSweep(
  shared: Shared,
  { kick, deliverWebhooks, failed }: Delivery,
  { expireCalls }: Calls,
) {
  const { db, usage, connections, announce } = shared;

  return async function sweep() {
    await failed(await queue.sweep(db));
    await purgeExpiredTokens(db);
    await purgeUnusedClients(db);
    await purgeIdempotencyKeys(db);
    await usage.flush();
    await fireDueSchedules(db);
    for (const run of await stallRuns(db)) await announce(run.id);
    for (const run of await abandonCancelled(db)) await announce(run.id);
    const interrupted = await interruptStreams(db);
    if (interrupted.length > 0) await shared.onInterrupted(interrupted.map(({ id }) => id));
    for (const run of await expireWaits(db)) {
      await queue.enqueue(db, [
        {
          botId: run.botId,
          type: 'run.wait_expired',
          data: { runId: run.id },
          actorId: null,
          priority: true,
        },
      ]);
      await announce(run.id);
      kick(run.botId);
    }
    await expireCalls(and(eq(botCalls.status, 'deferred'), lt(botCalls.expiresAt, new Date())));
    for (const botId of connections.keys()) kick(botId);
    await deliverWebhooks();
  };
}
