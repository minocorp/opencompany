import { openapi } from '@orpc/openapi';
import { z } from 'zod';
import { authenticated } from '../../orpc/base.ts';
import { requireTeam } from '../teams/model.ts';
import { Cycle, cyclesBehind, listCycles, syncCycles } from './model.ts';

export const cycles = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/teams/{teamId}/cycles',
        summary: 'List cycles of a team',
        description:
          'Oldest first. Closed cycles report their numbers as they stood when they ended.',
      }),
    )
    .input(z.object({ teamId: z.uuid() }))
    .output(z.array(Cycle))
    .handler(async ({ input, context }) => {
      await requireTeam(context.db, input.teamId, context.actor.id);
      if (await cyclesBehind(context.db, input.teamId))
        await context.events.write(null, (tx, emit) => syncCycles(tx, emit, input.teamId));
      return listCycles(context.db, { teamId: input.teamId });
    }),
};
