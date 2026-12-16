import { openapi } from '@orpc/openapi';
import { eventIterator } from '@orpc/server';
import { z } from 'zod';
import { Event } from '../../events/types.ts';
import { Signal } from '../../live/live.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireMember } from '../workspaces/access.ts';

const Cursor = z.coerce.number().int().min(0);

export const events = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/events',
        summary: 'List events after a cursor',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        after: Cursor.default(0),
        limit: z.coerce.number().int().min(1).max(500).default(100),
      }),
    )
    .output(z.array(Event))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.events.read(input.workspaceId, context.actor.id, input.after, input.limit);
    }),

  subscribe: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/events/stream',
        summary: 'Stream events as they happen',
        description:
          'Also streams `presence` (who is online, sent first and on every change) and `typing` signals. They carry no `seq` and are not replayed.',
      }),
    )
    .input(z.object({ workspaceId: z.uuid(), after: Cursor.optional() }))
    .output(eventIterator(z.union([Event, Signal])))
    .handler(async function* ({ input, context, signal }) {
      const authorize = () =>
        requireMember(context.db, input.workspaceId, context.actor.id).then(() => {});
      await authorize();
      const connection = await context.live.connect(input.workspaceId, context.actor.id);
      const access = context.revocations.watch(context.actor, signal, input.workspaceId);
      try {
        yield* context.events.follow({
          workspaceId: input.workspaceId,
          viewerId: context.actor.id,
          after: input.after,
          signal: access.signal,
          authorize,
          signals: connection.signals,
        });
        access.check();
      } finally {
        access.release();
        await connection.close();
      }
    }),
};
