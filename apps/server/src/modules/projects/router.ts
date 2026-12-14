import { asc, desc, eq, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { projects as table, projectUpdates as updates } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { requireMember, requireWorkspaceMember } from '../workspaces/access.ts';
import {
  findProject,
  Project,
  ProjectHealth,
  ProjectStatus,
  ProjectUpdate,
  projectColumns,
  projectUpdateColumns,
  requireProject,
} from './model.ts';

const Name = z.string().trim().min(1).max(120);
const Description = z.string().max(100_000);
const Day = z.iso.date();
const ProjectId = z.object({ projectId: z.uuid() });

const statusOrder = sql`case ${table.status}
  when 'started' then 0 when 'planned' then 1 when 'paused' then 2
  when 'completed' then 3 else 4 end`;

function requireDates(startDate: string | null | undefined, targetDate: string | null | undefined) {
  if (startDate && targetDate && targetDate < startDate)
    throw new ORPCError('BAD_REQUEST', { message: 'The target date comes before the start date' });
}

function requireLead(tx: Database, workspaceId: string, leadId: string | null | undefined) {
  if (!leadId) return;
  return requireWorkspaceMember(tx, workspaceId, leadId, 'Pick a lead in this workspace');
}

export const projects = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/projects',
        summary: 'List projects',
        description: 'Started first, then planned, paused, completed and canceled.',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Project))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select(projectColumns)
        .from(table)
        .where(eq(table.workspaceId, input.workspaceId))
        .orderBy(statusOrder, asc(table.targetDate), desc(table.id));
    }),

  get: authenticated
    .meta(openapi({ method: 'GET', path: '/projects/{projectId}', summary: 'Get a project' }))
    .input(ProjectId)
    .output(Project)
    .handler(async ({ input, context }) => {
      await requireProject(context.db, input.projectId, context.actor.id);
      return (await findProject(context.db, input.projectId))!;
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/projects',
        summary: 'Create a project',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        name: Name,
        description: Description.default(''),
        status: ProjectStatus.default('planned'),
        leadId: z.uuid().nullable().default(null),
        startDate: Day.nullable().default(null),
        targetDate: Day.nullable().default(null),
      }),
    )
    .output(Project)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      requireDates(input.startDate, input.targetDate);
      return context.events.write(context.actor.id, async (tx, emit) => {
        await requireLead(tx, input.workspaceId, input.leadId);
        const [created] = await tx
          .insert(table)
          .values({ ...input, creatorId: context.actor.id })
          .returning({ id: table.id });
        emit(input.workspaceId, { type: 'project.created', data: { projectId: created!.id } });
        return (await findProject(tx, created!.id))!;
      });
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/projects/{projectId}',
        summary: 'Change a project',
        description: 'Send only the fields to change. `null` clears lead or dates.',
      }),
    )
    .input(
      ProjectId.extend({
        name: Name.optional(),
        description: Description.optional(),
        status: ProjectStatus.optional(),
        leadId: z.uuid().nullable().optional(),
        startDate: Day.nullable().optional(),
        targetDate: Day.nullable().optional(),
      }),
    )
    .output(Project)
    .handler(async ({ input, context }) => {
      const project = await requireProject(context.db, input.projectId, context.actor.id);
      const { projectId, ...fields } = input;
      const values = Object.fromEntries(
        Object.entries(fields).filter(([, value]) => value !== undefined),
      ) as Partial<typeof table.$inferInsert>;
      return context.events.write(context.actor.id, async (tx, emit) => {
        const before = (await findProject(tx, projectId))!;
        requireDates(
          values.startDate === undefined ? before.startDate : values.startDate,
          values.targetDate === undefined ? before.targetDate : values.targetDate,
        );
        await requireLead(tx, project.workspaceId, values.leadId);
        if (Object.keys(values).length > 0) {
          await tx
            .update(table)
            .set({ ...values, updatedAt: new Date() })
            .where(eq(table.id, projectId));
        }
        const after = (await findProject(tx, projectId))!;
        const changes = Object.keys(values)
          .map((field) => ({
            field,
            from: asJson(before[field as keyof typeof before]),
            to: asJson(after[field as keyof typeof after]),
          }))
          .filter(({ from, to }) => JSON.stringify(from) !== JSON.stringify(to));
        if (changes.length > 0)
          emit(project.workspaceId, { type: 'project.updated', data: { projectId, changes } });
        return after;
      });
    }),

  delete: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/projects/{projectId}',
        summary: 'Delete a project',
        description:
          'Only its creator or workspace admins can delete it. Its issues stay, without a project.',
      }),
    )
    .input(ProjectId)
    .handler(async ({ input, context }) => {
      const project = await requireProject(context.db, input.projectId, context.actor.id);
      if (project.creatorId !== context.actor.id && project.role === 'member')
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the creator or workspace admins can delete',
        });
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.delete(table).where(eq(table.id, project.id));
        emit(project.workspaceId, { type: 'project.deleted', data: { projectId: project.id } });
      });
    }),
};

export const projectUpdates = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/projects/{projectId}/updates',
        summary: 'List updates of a project',
        description: 'Newest first.',
      }),
    )
    .input(ProjectId)
    .output(z.array(ProjectUpdate))
    .handler(async ({ input, context }) => {
      await requireProject(context.db, input.projectId, context.actor.id);
      return context.db
        .select(projectUpdateColumns)
        .from(updates)
        .where(eq(updates.projectId, input.projectId))
        .orderBy(desc(updates.id));
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/projects/{projectId}/updates',
        summary: 'Post an update on a project',
        description: 'Its health becomes the health of the project.',
      }),
    )
    .input(ProjectId.extend({ health: ProjectHealth, body: z.string().trim().min(1).max(20_000) }))
    .output(ProjectUpdate)
    .handler(async ({ input, context }) => {
      const project = await requireProject(context.db, input.projectId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [created] = await tx
          .insert(updates)
          .values({ ...input, authorId: context.actor.id })
          .returning(projectUpdateColumns);
        emit(project.workspaceId, {
          type: 'project_update.created',
          data: { projectId: project.id, updateId: created!.id },
        });
        return created!;
      });
    }),

  delete: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/project-updates/{updateId}',
        summary: 'Delete a project update',
        description: 'Only its author or workspace admins can delete it.',
      }),
    )
    .input(z.object({ updateId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const [update] = await context.db
        .select({ projectId: updates.projectId, authorId: updates.authorId })
        .from(updates)
        .where(eq(updates.id, input.updateId));
      if (!update) throw new ORPCError('NOT_FOUND');
      const project = await requireProject(context.db, update.projectId, context.actor.id);
      if (update.authorId !== context.actor.id && project.role === 'member')
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the author or workspace admins can delete',
        });
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.delete(updates).where(eq(updates.id, input.updateId));
        emit(project.workspaceId, {
          type: 'project_update.deleted',
          data: { projectId: project.id, updateId: input.updateId },
        });
      });
    }),
};

function asJson(value: unknown): z.core.util.JSONType {
  return value instanceof Date ? value.toISOString() : ((value ?? null) as z.core.util.JSONType);
}
