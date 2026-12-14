import { openapi } from '@orpc/openapi';
import { eventIterator } from '@orpc/server';
import { z } from 'zod';
import { Event } from '../../events/types.ts';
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
      }),
    )
    .input(z.object({ workspaceId: z.uuid(), after: Cursor.optional() }))
    .output(eventIterator(Event))
    .handler(async function* ({ input, context, signal }) {
      const authorize = () =>
        requireMember(context.db, input.workspaceId, context.actor.id).then(() => {});
      await authorize();
      yield* context.events.follow({
        workspaceId: input.workspaceId,
        viewerId: context.actor.id,
        after: input.after,
        signal,
        authorize,
      });
    }),
};
