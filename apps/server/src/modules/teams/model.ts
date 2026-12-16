import { and, asc, eq, inArray } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { issueStatuses, members, teams } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';

export const StatusCategory = z.enum(['backlog', 'unstarted', 'started', 'completed', 'canceled']);

const IssueStatus = z.object({
  id: z.uuid(),
  name: z.string(),
  category: StatusCategory,
  color: z.string(),
  position: z.number().int(),
});

export const Team = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  key: z.string(),
  cycleWeeks: z.number().int().nullable(),
  cyclesStartOn: z.iso.date().nullable(),
  statuses: z.array(IssueStatus),
});

export const TeamKey = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{0,4}$/, 'Use 1 to 5 letters or digits, starting with a letter');

const defaultStatuses = [
  { name: 'Backlog', category: 'backlog', color: '#a1a1aa' },
  { name: 'Todo', category: 'unstarted', color: '#d4d4d8' },
  { name: 'In Progress', category: 'started', color: '#eab308' },
  { name: 'Done', category: 'completed', color: '#22c55e' },
  { name: 'Canceled', category: 'canceled', color: '#71717a' },
] as const;

export function keyFor(name: string) {
  const letters = name.toUpperCase().replaceAll(/[^A-Z]/g, '');
  return letters.slice(0, 3) || 'TEAM';
}

export async function createTeam(
  tx: Database,
  emit: Emit,
  team: { workspaceId: string; name: string; key: string },
) {
  const [created] = await tx
    .insert(teams)
    .values(team)
    .onConflictDoNothing()
    .returning({ id: teams.id });
  if (!created) return null;
  await tx
    .insert(issueStatuses)
    .values(
      defaultStatuses.map((status, position) => ({ ...status, position, teamId: created.id })),
    );
  emit(team.workspaceId, {
    type: 'team.created',
    data: { teamId: created.id, name: team.name, key: team.key },
  });
  return created.id;
}

export async function requireTeam(db: Database, teamId: string, userId: string) {
  const [team] = await db
    .select({ id: teams.id, workspaceId: teams.workspaceId, key: teams.key })
    .from(teams)
    .innerJoin(members, and(eq(members.workspaceId, teams.workspaceId), eq(members.userId, userId)))
    .where(eq(teams.id, teamId));
  if (!team) throw new ORPCError('NOT_FOUND');
  return team;
}

export async function findTeams(db: Database, where: { workspaceId: string } | { teamId: string }) {
  const rows = await db
    .select({
      id: teams.id,
      workspaceId: teams.workspaceId,
      name: teams.name,
      key: teams.key,
      cycleWeeks: teams.cycleWeeks,
      cyclesStartOn: teams.cyclesStartOn,
    })
    .from(teams)
    .where(
      'teamId' in where ? eq(teams.id, where.teamId) : eq(teams.workspaceId, where.workspaceId),
    )
    .orderBy(asc(teams.name));
  if (rows.length === 0) return [];
  const statuses = await db
    .select({
      id: issueStatuses.id,
      teamId: issueStatuses.teamId,
      name: issueStatuses.name,
      category: issueStatuses.category,
      color: issueStatuses.color,
      position: issueStatuses.position,
    })
    .from(issueStatuses)
    .where(
      inArray(
        issueStatuses.teamId,
        rows.map(({ id }) => id),
      ),
    )
    .orderBy(asc(issueStatuses.position));
  const byTeam = Map.groupBy(statuses, (status) => status.teamId);
  return rows.map((team) => ({ ...team, statuses: byTeam.get(team.id) ?? [] }));
}
