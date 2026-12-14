import { eq } from 'drizzle-orm';
import { issues, teams, users, workspaces } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { identifierOf } from '../modules/issues/model.ts';
import type { Delivery } from './recipients.ts';

export async function assignmentOf(
  db: Database,
  issueId: string,
  actorId: string,
): Promise<Delivery | null> {
  const [issue] = await db
    .select({
      identifier: identifierOf,
      title: issues.title,
      assigneeId: issues.assigneeId,
      slug: workspaces.slug,
    })
    .from(issues)
    .innerJoin(teams, eq(teams.id, issues.teamId))
    .innerJoin(workspaces, eq(workspaces.id, teams.workspaceId))
    .where(eq(issues.id, issueId));
  if (!issue?.assigneeId || issue.assigneeId === actorId) return null;
  const [actor] = await db.select({ name: users.name }).from(users).where(eq(users.id, actorId));
  return {
    userIds: [issue.assigneeId],
    notification: {
      title: `${issue.identifier} ${issue.title}`,
      body: `${actor?.name ?? 'Someone'} assigned this to you`,
      url: `/${issue.slug}/issue/${issue.identifier}`,
      tag: issue.identifier,
    },
  };
}
