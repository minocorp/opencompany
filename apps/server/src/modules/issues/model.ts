import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { issues, teams } from '@opencompany/db/schema';

export const Priority = z.number().int().min(0).max(4);

export const Issue = z.object({
  id: z.uuid(),
  identifier: z.string(),
  workspaceId: z.uuid(),
  teamId: z.uuid(),
  number: z.number().int(),
  title: z.string(),
  description: z.string(),
  statusId: z.uuid(),
  priority: Priority,
  assigneeId: z.uuid().nullable(),
  creatorId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  dueDate: z.iso.date().nullable(),
  projectId: z.uuid().nullable(),
  cycleId: z.uuid().nullable(),
  labelIds: z.array(z.uuid()),
  channelId: z.uuid(),
  subIssueCount: z.number().int(),
  commentCount: z.number().int(),
  completedAt: z.date().nullable(),
  canceledAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type Issue = z.infer<typeof Issue>;

export const identifierOf = sql<string>`${teams.key} || '-' || ${issues.number}`;

const labelIds = sql<string[]>`coalesce(
  (select array_agg(issue_labels.label_id order by issue_labels.label_id) from issue_labels where issue_labels.issue_id = issues.id),
  '{}'
)`;

const subIssueCount = sql<number>`(
  select count(*) from issues as children where children.parent_id = issues.id
)`.mapWith(Number);

const commentCount = sql<number>`(
  select count(*) from messages
  where messages.channel_id = issues.channel_id and messages.deleted_at is null
)`.mapWith(Number);

export const issueColumns = {
  id: issues.id,
  identifier: identifierOf,
  workspaceId: teams.workspaceId,
  teamId: issues.teamId,
  number: issues.number,
  title: issues.title,
  description: issues.description,
  statusId: issues.statusId,
  priority: issues.priority,
  assigneeId: issues.assigneeId,
  creatorId: issues.creatorId,
  parentId: issues.parentId,
  dueDate: issues.dueDate,
  projectId: issues.projectId,
  cycleId: issues.cycleId,
  labelIds,
  channelId: issues.channelId,
  subIssueCount,
  commentCount,
  completedAt: issues.completedAt,
  canceledAt: issues.canceledAt,
  createdAt: issues.createdAt,
  updatedAt: issues.updatedAt,
};
