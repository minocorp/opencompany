import { asc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { members, users, workspaces as table } from '@opencompany/db/schema';
import { authed, human } from '../../orpc/base.ts';
import { requireMember } from './access.ts';

const Role = z.enum(['owner', 'admin', 'member']);
const Slug = z
  .string()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const Workspace = z.object({ id: z.uuid(), name: z.string(), slug: z.string(), role: Role });
const Member = z.object({
  userId: z.uuid(),
  kind: z.enum(['human', 'bot']),
  name: z.string(),
  email: z.string().nullable(),
  role: Role,
});

export const workspaces = {
  create: human
    .meta(openapi({ method: 'POST', path: '/workspaces', summary: 'Create a workspace' }))
    .input(z.object({ name: z.string().trim().min(1).max(100), slug: Slug }))
    .output(Workspace)
    .handler(({ input, context }) =>
      context.events.write(context.actor.id, async (tx, emit) => {
        const [workspace] = await tx
          .insert(table)
          .values(input)
          .onConflictDoNothing()
          .returning({ id: table.id, name: table.name, slug: table.slug });
        if (!workspace) throw new ORPCError('CONFLICT', { message: 'Slug is taken' });

        await tx
          .insert(members)
          .values({ workspaceId: workspace.id, userId: context.actor.id, role: 'owner' });
        emit(workspace.id, {
          type: 'workspace.created',
          data: { name: workspace.name, slug: workspace.slug },
        });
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
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select({
          userId: users.id,
          kind: users.kind,
          name: users.name,
          email: users.email,
          role: members.role,
        })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(eq(members.workspaceId, input.workspaceId))
        .orderBy(asc(users.name));
    }),
};
