import { and, eq, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { members, projects, projectUpdates } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

export const ProjectStatus = z.enum(['planned', 'started', 'paused', 'completed', 'canceled']);
export const ProjectHealth = z.enum(['on_track', 'at_risk', 'off_track']);

export const Project = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  description: z.string(),
  status: ProjectStatus,
  leadId: z.uuid().nullable(),
  creatorId: z.uuid().nullable(),
  startDate: z.iso.date().nullable(),
  targetDate: z.iso.date().nullable(),
  scope: z.number().int(),
  started: z.number().int(),
  completed: z.number().int(),
  health: ProjectHealth.nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export type Project = z.infer<typeof Project>;

export const ProjectUpdate = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  authorId: z.uuid().nullable(),
  health: ProjectHealth,
  body: z.string(),
  createdAt: z.date(),
});

function countWhere(condition: string) {
  return sql<number>`(
    select count(*) from issues
    join issue_statuses on issue_statuses.id = issues.status_id
    where issues.project_id = projects.id and ${sql.raw(condition)}
  )`.mapWith(Number);
}

const latestHealth = sql<z.infer<typeof ProjectHealth> | null>`(
  select project_updates.health from project_updates
  where project_updates.project_id = projects.id
  order by project_updates.id desc limit 1
)`;

export const projectColumns = {
  id: projects.id,
  workspaceId: projects.workspaceId,
  name: projects.name,
  description: projects.description,
  status: projects.status,
  leadId: projects.leadId,
  creatorId: projects.creatorId,
  startDate: projects.startDate,
  targetDate: projects.targetDate,
  scope: countWhere(`issue_statuses.category <> 'canceled'`),
  started: countWhere(`issue_statuses.category = 'started'`),
  completed: countWhere(`issue_statuses.category = 'completed'`),
  health: latestHealth,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
};

export const projectUpdateColumns = {
  id: projectUpdates.id,
  projectId: projectUpdates.projectId,
  authorId: projectUpdates.authorId,
  health: projectUpdates.health,
  body: projectUpdates.body,
  createdAt: projectUpdates.createdAt,
};

export async function findProject(db: Database, projectId: string) {
  const [project] = await db
    .select(projectColumns)
    .from(projects)
    .where(eq(projects.id, projectId));
  return project;
}

export async function requireProject(db: Database, projectId: string, userId: string) {
  const [project] = await db
    .select({
      id: projects.id,
      workspaceId: projects.workspaceId,
      creatorId: projects.creatorId,
      role: members.role,
    })
    .from(projects)
    .innerJoin(
      members,
      and(eq(members.workspaceId, projects.workspaceId), eq(members.userId, userId)),
    )
    .where(eq(projects.id, projectId));
  if (!project) throw new ORPCError('NOT_FOUND');
  return project;
}

export async function requireProjectIn(db: Database, workspaceId: string, projectId: string) {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
  if (!project) throw new ORPCError('BAD_REQUEST', { message: 'Pick a project in this workspace' });
}
