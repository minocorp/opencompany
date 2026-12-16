import { eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { teams as table } from '@opencompany/db/schema';
import { authenticated } from '../../orpc/base.ts';
import { today, weekStart } from '../../lib/dates.ts';
import { name } from '../../lib/text.ts';
import { rescheduleCycles, stopCycles, syncCycles } from '../cycles/model.ts';
import { timeZoneOf } from '../users/profile.ts';
import { requireMember } from '../workspaces/access.ts';
import { createTeam, findTeams, requireTeam, Team, TeamKey } from './model.ts';

const Name = name(60);

const Cycles = z.object({
  weeks: z.number().int().min(1).max(8),
  startsOn: z.iso.date().optional(),
});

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
    .input(z.object({ workspaceId: z.uuid(), name: Name, key: TeamKey }))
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

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/teams/{teamId}',
        summary: 'Change a team',
        description:
          'Turn cycles on with `cycles`, or off with `null`. Turning them on schedules the current cycle and two more, starting on `startsOn` (default: this Monday). Changing the length moves only cycles that have not started.',
      }),
    )
    .input(
      z.object({
        teamId: z.uuid(),
        name: Name.optional(),
        cycles: Cycles.nullable().optional(),
      }),
    )
    .output(Team)
    .handler(async ({ input, context }) => {
      const team = await requireTeam(context.db, input.teamId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [current] = await tx
          .select({ cycleWeeks: table.cycleWeeks })
          .from(table)
          .where(eq(table.id, team.id))
          .for('update');
        const values: Partial<typeof table.$inferInsert> = {};
        if (input.name !== undefined) values.name = input.name;
        if (input.cycles === null && current!.cycleWeeks !== null) {
          Object.assign(values, { cycleWeeks: null, cyclesStartOn: null });
          await stopCycles(tx, team.id);
        }
        if (input.cycles && current!.cycleWeeks === null)
          Object.assign(values, {
            cycleWeeks: input.cycles.weeks,
            cyclesStartOn:
              input.cycles.startsOn ??
              weekStart(today(new Date(), await timeZoneOf(tx, context.actor.id))),
          });
        if (
          input.cycles &&
          current!.cycleWeeks !== null &&
          input.cycles.weeks !== current!.cycleWeeks
        ) {
          values.cycleWeeks = input.cycles.weeks;
          await rescheduleCycles(tx, team.id, input.cycles.weeks);
        }
        if (Object.keys(values).length > 0) {
          await tx.update(table).set(values).where(eq(table.id, team.id));
          emit(team.workspaceId, { type: 'team.updated', data: { teamId: team.id } });
        }
        if (input.cycles !== undefined) {
          await syncCycles(tx, emit, team.id);
          emit(team.workspaceId, { type: 'cycle.changed', data: { teamId: team.id } });
        }
        const [updated] = await findTeams(tx, { teamId: team.id });
        return updated!;
      });
    }),
};
