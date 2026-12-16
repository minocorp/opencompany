import { and, desc, eq, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botDeliveries } from '@opencompany/db/schema';
import * as queue from '../../bots/queue.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireManagedBot } from './access.ts';
import { BotId } from './model.ts';

export const deliveries = {
  summary: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/bots/{botId}/deliveries',
        summary: "See a bot's waiting and failed events",
      }),
    )
    .input(BotId)
    .output(
      z.object({
        pending: z.number().int(),
        leased: z.number().int(),
        failed: z.array(
          z.object({
            id: z.uuid(),
            type: z.string(),
            attempts: z.number().int(),
            failure: z.string().nullable(),
            createdAt: z.date(),
          }),
        ),
        oldestPendingAt: z.date().nullable(),
        connections: z.array(
          z.object({
            id: z.uuid(),
            inFlight: z.number().int(),
            maxInFlight: z.number().int(),
            observing: z.boolean(),
          }),
        ),
      }),
    )
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      const counts = await context.db
        .select({
          status: botDeliveries.status,
          total: sql<number>`count(*)::int`,
          oldest: sql<Date | null>`min(${botDeliveries.createdAt})`,
        })
        .from(botDeliveries)
        .where(eq(botDeliveries.botId, input.botId))
        .groupBy(botDeliveries.status);
      const failed = await context.db
        .select({
          id: botDeliveries.id,
          type: botDeliveries.type,
          attempts: botDeliveries.attempts,
          failure: botDeliveries.failure,
          createdAt: botDeliveries.createdAt,
        })
        .from(botDeliveries)
        .where(and(eq(botDeliveries.botId, input.botId), eq(botDeliveries.status, 'failed')))
        .orderBy(desc(botDeliveries.createdAt))
        .limit(100);
      const count = (status: string) => counts.find((row) => row.status === status)?.total ?? 0;
      const oldest = counts.find((row) => row.status === 'pending')?.oldest;
      return {
        pending: count('pending'),
        leased: count('leased'),
        failed,
        oldestPendingAt: oldest ? new Date(oldest) : null,
        connections: context.bots.connectionsOf(input.botId),
      };
    }),

  retry: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/bots/{botId}/deliveries/{deliveryId}/retry',
        summary: 'Send a failed event again',
      }),
    )
    .input(BotId.extend({ deliveryId: z.uuid() }))
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      if (!(await queue.retry(context.db, input.botId, input.deliveryId)))
        throw new ORPCError('NOT_FOUND');
      await context.bots.sweep();
    }),

  discard: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/bots/{botId}/deliveries/{deliveryId}',
        summary: 'Drop a waiting or failed event',
      }),
    )
    .input(BotId.extend({ deliveryId: z.uuid() }))
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      if (!(await queue.discard(context.db, input.botId, input.deliveryId)))
        throw new ORPCError('NOT_FOUND');
    }),
};
