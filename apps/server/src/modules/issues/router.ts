import { and, asc, desc, eq, ilike, inArray, isNull, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  channels,
  issueLabels,
  issueStatuses,
  issues as table,
  labels,
  messages,
  teams,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { requireMember, requireWorkspaceMember } from '../workspaces/access.ts';
import { findIssue, requireIssue, requireTeam, selectIssues } from './access.ts';
import { requireOpenCycle, touchCycles } from '../cycles/model.ts';
import { requireProjectIn } from '../projects/model.ts';
import { Activity, listActivities, recordChanges, recordCreation } from './activity.ts';
import { Issue, Priority } from './model.ts';

const Title = z.string().trim().min(1).max(255);
const Description = z.string().max(100_000);
const DueDate = z.iso.date();
const LabelIds = z
  .array(z.uuid())
  .max(20)
  .transform((ids) => [...new Set(ids)]);
const Identifier = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z][A-Z0-9]{0,4})-(\d+)$/, 'Use an identifier such as ENG-12');

const IssueId = z.object({ issueId: z.uuid() });

const Category = z.enum(['backlog', 'unstarted', 'started', 'completed', 'canceled']);

type Workspace = { workspaceId: string };

function timestampsFor(category: z.infer<typeof Category>) {
  const now = new Date();
  return {
    completedAt: category === 'completed' ? now : null,
    canceledAt: category === 'canceled' ? now : null,
  };
}

async function statusOf(tx: Database, teamId: string, statusId: string | undefined) {
  const [status] = await tx
    .select({ id: issueStatuses.id, category: issueStatuses.category })
    .from(issueStatuses)
    .where(
      and(
        eq(issueStatuses.teamId, teamId),
        statusId ? eq(issueStatuses.id, statusId) : eq(issueStatuses.category, 'unstarted'),
      ),
    )
    .orderBy(asc(issueStatuses.position))
    .limit(1);
  if (!status) throw new ORPCError('BAD_REQUEST', { message: 'Pick a status of this team' });
  return status;
}

function requireAssignee(tx: Database, { workspaceId }: Workspace, userId: string) {
  return requireWorkspaceMember(tx, workspaceId, userId, 'Assign someone in this workspace');
}

async function requireLabels(tx: Database, { workspaceId }: Workspace, labelIds: string[]) {
  if (labelIds.length === 0) return;
  const found = await tx
    .select({ id: labels.id })
    .from(labels)
    .where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, labelIds)));
  if (found.length !== labelIds.length)
    throw new ORPCError('BAD_REQUEST', { message: 'Use labels of this workspace' });
}

async function requireParent(
  tx: Database,
  { workspaceId }: Workspace,
  parentId: string,
  issueId?: string,
) {
  const [parent] = await tx
    .select({ id: table.id })
    .from(table)
    .innerJoin(teams, eq(teams.id, table.teamId))
    .where(and(eq(table.id, parentId), eq(teams.workspaceId, workspaceId)));
  if (!parent) throw new ORPCError('BAD_REQUEST', { message: 'Pick a parent in this workspace' });
  if (!issueId) return;
  for (let ancestor: string | null = parentId; ancestor;) {
    if (ancestor === issueId)
      throw new ORPCError('BAD_REQUEST', { message: 'An issue cannot be its own ancestor' });
    const [above] = await tx
      .select({ parentId: table.parentId })
      .from(table)
      .where(eq(table.id, ancestor));
    ancestor = above?.parentId ?? null;
  }
}

async function requireCycle(tx: Database, teamId: string, cycleId: string) {
  if (!(await requireOpenCycle(tx, teamId, cycleId)))
    throw new ORPCError('BAD_REQUEST', {
      message: 'Pick a current or upcoming cycle of this team',
    });
}

async function setLabels(tx: Database, issueId: string, labelIds: string[]) {
  await tx.delete(issueLabels).where(eq(issueLabels.issueId, issueId));
  if (labelIds.length > 0)
    await tx.insert(issueLabels).values(labelIds.map((labelId) => ({ issueId, labelId })));
}

export const issues = {
  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/teams/{teamId}/issues',
        summary: 'Create an issue',
        description: 'Starts in the first Todo status unless `statusId` says otherwise.',
      }),
    )
    .input(
      z.object({
        teamId: z.uuid(),
        title: Title,
        description: Description.default(''),
        statusId: z.uuid().optional(),
        priority: Priority.default(0),
        assigneeId: z.uuid().nullable().default(null),
        labelIds: LabelIds.default([]),
        parentId: z.uuid().nullable().default(null),
        dueDate: DueDate.nullable().default(null),
        projectId: z.uuid().nullable().default(null),
        cycleId: z.uuid().nullable().default(null),
      }),
    )
    .output(Issue)
    .handler(async ({ input, context }) => {
      const team = await requireTeam(context.db, input.teamId, context.actor.id);
      const issue = await context.events.write(context.actor.id, async (tx, emit) => {
        const status = await statusOf(tx, team.id, input.statusId);
        if (input.assigneeId) await requireAssignee(tx, team, input.assigneeId);
        await requireLabels(tx, team, input.labelIds);
        if (input.parentId) await requireParent(tx, team, input.parentId);
        if (input.projectId) await requireProjectIn(tx, team.workspaceId, input.projectId);
        if (input.cycleId) await requireCycle(tx, team.id, input.cycleId);

        const [{ number }] = (await tx
          .update(teams)
          .set({ lastIssueNumber: sql`${teams.lastIssueNumber} + 1` })
          .where(eq(teams.id, team.id))
          .returning({ number: teams.lastIssueNumber })) as [{ number: number }];
        const identifier = `${team.key}-${number}`;

        const [channel] = await tx
          .insert(channels)
          .values({
            workspaceId: team.workspaceId,
            kind: 'issue',
            name: identifier,
            createdBy: context.actor.id,
          })
          .returning({ id: channels.id });
        const [created] = await tx
          .insert(table)
          .values({
            teamId: team.id,
            number,
            title: input.title,
            description: input.description,
            statusId: status.id,
            priority: input.priority,
            assigneeId: input.assigneeId,
            creatorId: context.actor.id,
            parentId: input.parentId,
            dueDate: input.dueDate,
            projectId: input.projectId,
            cycleId: input.cycleId,
            channelId: channel!.id,
            ...timestampsFor(status.category),
          })
          .returning({ id: table.id });
        await setLabels(tx, created!.id, input.labelIds);
        await recordCreation(tx, created!.id, context.actor.id);
        await touchCycles(tx, [input.cycleId]);

        emit(team.workspaceId, {
          type: 'issue.created',
          data: { issueId: created!.id, identifier },
        });
        return (await findIssue(tx, created!.id))!;
      });
      if (issue.assigneeId) {
        void context.push.notifyAssignment(issue.id, context.actor.id);
        void context.announce.assignment(issue.id, context.actor.id);
        void context.inbox.assignment(issue.id, context.actor.id);
      }
      return issue;
    }),

  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/issues',
        summary: 'List issues',
        description: 'Ordered by status, then priority, then newest first.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        teamId: z.uuid().optional(),
        assigneeId: z.uuid().optional(),
        creatorId: z.uuid().optional(),
        labelId: z.uuid().optional(),
        parentId: z.uuid().optional(),
        projectId: z.uuid().optional(),
        cycleId: z.uuid().optional(),
        priority: z.coerce.number().pipe(Priority).optional(),
        categories: z.array(Category).optional(),
        query: z.string().trim().max(200).optional(),
        limit: z.coerce.number().int().min(1).max(500).default(250),
      }),
    )
    .output(z.array(Issue))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return selectIssues(context.db)
        .innerJoin(issueStatuses, eq(issueStatuses.id, table.statusId))
        .where(
          and(
            eq(teams.workspaceId, input.workspaceId),
            input.teamId ? eq(table.teamId, input.teamId) : undefined,
            input.assigneeId ? eq(table.assigneeId, input.assigneeId) : undefined,
            input.creatorId ? eq(table.creatorId, input.creatorId) : undefined,
            input.parentId ? eq(table.parentId, input.parentId) : undefined,
            input.projectId ? eq(table.projectId, input.projectId) : undefined,
            input.cycleId ? eq(table.cycleId, input.cycleId) : undefined,
            input.priority === undefined ? undefined : eq(table.priority, input.priority),
            input.labelId
              ? inArray(
                  table.id,
                  context.db
                    .select({ id: issueLabels.issueId })
                    .from(issueLabels)
                    .where(eq(issueLabels.labelId, input.labelId)),
                )
              : undefined,
            input.categories?.length
              ? inArray(issueStatuses.category, input.categories)
              : undefined,
            input.query
              ? ilike(table.title, `%${input.query.replaceAll(/[\\%_]/g, '\\$&')}%`)
              : undefined,
          ),
        )
        .orderBy(
          asc(issueStatuses.position),
          sql`case when ${table.priority} = 0 then 5 else ${table.priority} end`,
          desc(table.id),
        )
        .limit(input.limit);
    }),

  get: authenticated
    .meta(openapi({ method: 'GET', path: '/issues/{issueId}', summary: 'Get an issue' }))
    .input(IssueId)
    .output(Issue)
    .handler(async ({ input, context }) => {
      await requireIssue(context.db, input.issueId, context.actor.id);
      return (await findIssue(context.db, input.issueId))!;
    }),

  find: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/issues/{identifier}',
        summary: 'Find an issue by its identifier',
      }),
    )
    .input(z.object({ workspaceId: z.uuid(), identifier: Identifier }))
    .output(Issue)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const [, key, number] = /^(.+)-(\d+)$/.exec(input.identifier)!;
      const [issue] = await selectIssues(context.db).where(
        and(
          eq(teams.workspaceId, input.workspaceId),
          eq(teams.key, key!),
          eq(table.number, Number(number)),
        ),
      );
      if (!issue) throw new ORPCError('NOT_FOUND');
      return issue;
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/issues/{issueId}',
        summary: 'Change an issue',
        description:
          'Send only the fields to change. `null` clears assignee, parent, due date, project or cycle.',
      }),
    )
    .input(
      IssueId.extend({
        title: Title.optional(),
        description: Description.optional(),
        statusId: z.uuid().optional(),
        priority: Priority.optional(),
        assigneeId: z.uuid().nullable().optional(),
        labelIds: LabelIds.optional(),
        parentId: z.uuid().nullable().optional(),
        dueDate: DueDate.nullable().optional(),
        projectId: z.uuid().nullable().optional(),
        cycleId: z.uuid().nullable().optional(),
      }),
    )
    .output(Issue)
    .handler(async ({ input, context }) => {
      const current = await requireIssue(context.db, input.issueId, context.actor.id);
      const { issueId, labelIds, ...fields } = input;
      const changed = Object.keys(fields).filter(
        (key) => fields[key as keyof typeof fields] !== undefined,
      );
      if (labelIds) changed.push('labelIds');

      const issue = await context.events.write(context.actor.id, async (tx, emit) => {
        const before = (await findIssue(tx, issueId))!;
        const values: Partial<typeof table.$inferInsert> = {};
        if (fields.title !== undefined) values.title = fields.title;
        if (fields.description !== undefined) values.description = fields.description;
        if (fields.priority !== undefined) values.priority = fields.priority;
        if (fields.dueDate !== undefined) values.dueDate = fields.dueDate;
        if (fields.statusId !== undefined && fields.statusId !== current.statusId) {
          const status = await statusOf(tx, current.teamId, fields.statusId);
          Object.assign(values, { statusId: status.id, ...timestampsFor(status.category) });
        }
        if (fields.assigneeId !== undefined) {
          if (fields.assigneeId) await requireAssignee(tx, current, fields.assigneeId);
          values.assigneeId = fields.assigneeId;
        }
        if (fields.parentId !== undefined) {
          if (fields.parentId) await requireParent(tx, current, fields.parentId, issueId);
          values.parentId = fields.parentId;
        }
        if (fields.projectId !== undefined) {
          if (fields.projectId) await requireProjectIn(tx, current.workspaceId, fields.projectId);
          values.projectId = fields.projectId;
        }
        if (fields.cycleId !== undefined && fields.cycleId !== before.cycleId) {
          if (fields.cycleId) await requireCycle(tx, current.teamId, fields.cycleId);
          values.cycleId = fields.cycleId;
        }
        if (labelIds) {
          await requireLabels(tx, current, labelIds);
          await setLabels(tx, issueId, labelIds);
        }
        if (Object.keys(values).length > 0)
          await tx
            .update(table)
            .set({ ...values, updatedAt: new Date() })
            .where(eq(table.id, issueId));
        const after = (await findIssue(tx, issueId))!;
        const changes = await recordChanges(tx, context.actor.id, before, after);
        await touchCycles(tx, [before.cycleId, after.cycleId]);
        if (changed.length > 0)
          emit(current.workspaceId, {
            type: 'issue.updated',
            data: { issueId, identifier: current.identifier, fields: changed, changes },
          });
        return after;
      });
      if (fields.assigneeId !== undefined && fields.assigneeId !== current.assigneeId)
        void context.announce.assignment(issueId, context.actor.id, current.assigneeId);
      if (fields.assigneeId && fields.assigneeId !== current.assigneeId) {
        void context.push.notifyAssignment(issueId, context.actor.id);
        void context.inbox.assignment(issueId, context.actor.id);
      }
      return issue;
    }),

  activity: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/issues/{issueId}/activity',
        summary: 'List changes to an issue',
        description:
          'Oldest first. Values are ids: status, assignee, labels, project and cycle by id, parent by identifier. Cycle moves made when a cycle ends have no actor.',
      }),
    )
    .input(IssueId)
    .output(z.array(Activity))
    .handler(async ({ input, context }) => {
      await requireIssue(context.db, input.issueId, context.actor.id);
      return listActivities(context.db, input.issueId);
    }),

  delete: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/issues/{issueId}',
        summary: 'Delete an issue',
        description: 'Only its creator or workspace admins can delete it. Sub-issues are kept.',
      }),
    )
    .input(IssueId)
    .handler(async ({ input, context }) => {
      const issue = await requireIssue(context.db, input.issueId, context.actor.id);
      if (issue.creatorId !== context.actor.id && issue.role === 'member')
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the creator or workspace admins can delete',
        });
      await context.events.write(context.actor.id, async (tx, emit) => {
        const now = new Date();
        const [{ cycleId }] = (await tx
          .delete(table)
          .where(eq(table.id, issue.id))
          .returning({ cycleId: table.cycleId })) as [{ cycleId: string | null }];
        await touchCycles(tx, [cycleId]);
        await tx
          .update(messages)
          .set({ body: '', deletedAt: now })
          .where(and(eq(messages.channelId, issue.channelId), isNull(messages.deletedAt)));
        await tx.update(channels).set({ archivedAt: now }).where(eq(channels.id, issue.channelId));
        emit(issue.workspaceId, {
          type: 'issue.deleted',
          data: { issueId: issue.id, identifier: issue.identifier },
        });
      });
    }),
};
