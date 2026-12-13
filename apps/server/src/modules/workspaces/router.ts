import { and, asc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { members, users, workspaces as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authed } from '../../orpc/base.ts';

const Role = z.enum(['owner', 'admin', 'member']);
const Slug = z
  .string()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const Workspace = z.object({ id: z.uuid(), name: z.string(), slug: z.string(), role: Role });
const Member = z.object({ userId: z.uuid(), name: z.string(), email: z.string(), role: Role });

export const workspaces = {
  create: authed
    .meta(openapi({ method: 'POST', path: '/workspaces', summary: 'Create a workspace' }))
    .input(z.object({ name: z.string().trim().min(1).max(100), slug: Slug }))
    .output(Workspace)
    .handler(({ input, context }) =>
      context.db.transaction(async (tx) => {
        const [workspace] = await tx
          .insert(table)
          .values(input)
          .onConflictDoNothing()
          .returning({ id: table.id, name: table.name, slug: table.slug });
        if (!workspace) throw new ORPCError('CONFLICT', { message: 'Slug is taken' });

        await tx
          .insert(members)
          .values({ workspaceId: workspace.id, userId: context.actor.id, role: 'owner' });
        return { ...workspace, role: 'owner' as const };
      }),
    ),

  list: authed
    .meta(openapi({ method: 'GET', path: '/workspaces', summary: 'List your workspaces' }))
    .output(z.array(Workspace))
    .handler(({ context }) =>
      context.db
        .select({ id: table.id, name: table.name, slug: table.slug, role: members.role })
        .from(members)
        .innerJoin(table, eq(table.id, members.workspaceId))
        .where(eq(members.userId, context.actor.id))
        .orderBy(asc(table.name)),
    ),

  members: authed
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/members',
        summary: 'List members',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Member))
    .handler(async ({ input, context }) => {
      await requireMembership(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select({ userId: users.id, name: users.name, email: users.email, role: members.role })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(eq(members.workspaceId, input.workspaceId))
        .orderBy(asc(users.name));
    }),
};

async function requireMembership(db: Database, workspaceId: string, userId: string) {
  const [membership] = await db
    .select({ role: members.role })
    .from(members)
    .where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)));
  if (!membership) throw new ORPCError('NOT_FOUND');
  return membership;
}
