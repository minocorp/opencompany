import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { authenticated } from '../../orpc/base.ts';
import { requireMember } from '../workspaces/access.ts';
import { createTeam, findTeams, Team, TeamKey } from './model.ts';

export const teams = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/teams',
        summary: 'List teams and their statuses',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Team))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return findTeams(context.db, { workspaceId: input.workspaceId });
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/teams',
        summary: 'Create a team',
        description: 'Its key prefixes issue identifiers, such as `ENG` in `ENG-12`.',
      }),
    )
    .input(
      z.object({ workspaceId: z.uuid(), name: z.string().trim().min(1).max(60), key: TeamKey }),
    )
    .output(Team)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const teamId = await createTeam(tx, emit, input);
        if (!teamId) throw new ORPCError('CONFLICT', { message: 'Team key is taken' });
        const [team] = await findTeams(tx, { teamId });
        return team!;
      });
    }),
};
