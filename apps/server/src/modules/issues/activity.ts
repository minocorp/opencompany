import { and, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { issueActivities, issues, teams } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { identifierOf } from './model.ts';
import type { Issue } from './model.ts';

const mergeWindow = 60_000;

const fields = [
  'title',
  'status',
  'priority',
  'assignee',
  'labels',
  'due_date',
  'parent',
  'project',
  'cycle',
] as const;

type Field = (typeof fields)[number];

const Value = z.union([z.string(), z.number(), z.array(z.string()), z.null()]);

export const Activity = z.object({
  id: z.uuid(),
  issueId: z.uuid(),
  actorId: z.uuid().nullable(),
  field: z.enum(['created', ...fields]),
  from: Value,
  to: Value,
  createdAt: z.date(),
});

type Value = z.infer<typeof Value>;

const same = (left: Value, right: Value) => JSON.stringify(left) === JSON.stringify(right);

async function parentIdentifier(tx: Database, parentId: string | null) {
  if (!parentId) return null;
  const [parent] = await tx
    .select({ identifier: identifierOf })
    .from(issues)
    .innerJoin(teams, eq(teams.id, issues.teamId))
    .where(eq(issues.id, parentId));
  return parent?.identifier ?? null;
}

async function valuesOf(tx: Database, issue: Issue): Promise<Record<Field, Value>> {
  return {
    title: issue.title,
    status: issue.statusId,
    priority: issue.priority,
    assignee: issue.assigneeId,
    labels: issue.labelIds,
    due_date: issue.dueDate,
    parent: await parentIdentifier(tx, issue.parentId),
    project: issue.projectId,
    cycle: issue.cycleId,
  };
}

export async function recordCreation(tx: Database, issueId: string, actorId: string) {
  await tx.insert(issueActivities).values({ issueId, actorId, field: 'created' });
}

export async function recordChanges(tx: Database, actorId: string, before: Issue, after: Issue) {
  const previous = await valuesOf(tx, before);
  const next = await valuesOf(tx, after);
  const changes: { field: string; from: Value; to: Value }[] = [];
  for (const field of fields) {
    if (same(previous[field], next[field])) continue;
    await record(tx, { issueId: after.id, actorId, field, from: previous[field], to: next[field] });
    changes.push({ field, from: previous[field], to: next[field] });
  }
  if (before.description !== after.description)
    changes.push({ field: 'description', from: before.description, to: after.description });
  return changes;
}

async function record(
  tx: Database,
  change: { issueId: string; actorId: string; field: Field; from: Value; to: Value },
) {
  const [recent] = await tx
    .select({
      id: issueActivities.id,
      actorId: issueActivities.actorId,
      field: issueActivities.field,
      from: issueActivities.from,
    })
    .from(issueActivities)
    .where(
      and(
        eq(issueActivities.issueId, change.issueId),
        gt(issueActivities.createdAt, new Date(Date.now() - mergeWindow)),
      ),
    )
    .orderBy(desc(issueActivities.id))
    .limit(1);
  if (!recent || recent.actorId !== change.actorId || recent.field !== change.field) {
    await tx.insert(issueActivities).values(change);
    return;
  }
  if (same(recent.from, change.to)) {
    await tx.delete(issueActivities).where(eq(issueActivities.id, recent.id));
    return;
  }
  await tx
    .update(issueActivities)
    .set({ to: change.to, createdAt: new Date() })
    .where(eq(issueActivities.id, recent.id));
}

export function listActivities(db: Database, issueId: string) {
  return db
    .select({
      id: issueActivities.id,
      issueId: issueActivities.issueId,
      actorId: issueActivities.actorId,
      field: issueActivities.field,
      from: issueActivities.from,
      to: issueActivities.to,
      createdAt: issueActivities.createdAt,
    })
    .from(issueActivities)
    .where(eq(issueActivities.issueId, issueId))
    .orderBy(issueActivities.id);
}
