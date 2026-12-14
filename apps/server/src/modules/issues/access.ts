import { and, eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { issues, members, teams } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { identifierOf, issueColumns } from './model.ts';

export function selectIssues(db: Database) {
  return db.select(issueColumns).from(issues).innerJoin(teams, eq(teams.id, issues.teamId));
}

export async function findIssue(db: Database, issueId: string) {
  const [issue] = await selectIssues(db).where(eq(issues.id, issueId));
  return issue;
}

export async function requireIssue(db: Database, issueId: string, userId: string) {
  const [issue] = await db
    .select({
      id: issues.id,
      identifier: identifierOf,
      teamId: issues.teamId,
      workspaceId: teams.workspaceId,
      channelId: issues.channelId,
      creatorId: issues.creatorId,
      assigneeId: issues.assigneeId,
      statusId: issues.statusId,
      role: members.role,
    })
    .from(issues)
    .innerJoin(teams, eq(teams.id, issues.teamId))
    .innerJoin(members, and(eq(members.workspaceId, teams.workspaceId), eq(members.userId, userId)))
    .where(eq(issues.id, issueId));
  if (!issue) throw new ORPCError('NOT_FOUND');
  return issue;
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
