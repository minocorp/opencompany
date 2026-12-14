import { asc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { members, workspaces as table } from '@opencompany/db/schema';
import { authenticated, human } from '../../orpc/base.ts';
import { Role } from './access.ts';
import { createTeam, keyFor } from '../teams/model.ts';

const reservedSlugs = new Set([
  'api',
  'assets',
  'auth',
  'avatars',
  'collaboration',
  'files',
  'health',
  'invite',
  'mcp',
  'new',
  'rpc',
  'settings',
  'sign-in',
  'sign-up',
]);

const Slug = z
  .string()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .refine((slug) => !reservedSlugs.has(slug), 'This address is reserved');

const Workspace = z.object({ id: z.uuid(), name: z.string(), slug: z.string(), role: Role });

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
        await createTeam(tx, emit, {
          workspaceId: workspace.id,
          name: workspace.name,
          key: keyFor(workspace.name),
        });
        return { ...workspace, role: 'owner' as const };
      }),
    ),

  list: authenticated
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
};
