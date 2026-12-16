import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { members, workspaces as table, type StoredImage } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { name } from '../../lib/text.ts';
import { authenticated, human } from '../../orpc/base.ts';
import type { Services } from '../../services.ts';
import { discardImage, storeImage } from '../users/avatar.ts';
import { Role } from '../../auth/roles.ts';
import { requireManager } from './access.ts';
import { createTeam, keyFor } from '../teams/model.ts';

const reservedSlugs = new Set([
  'api',
  'assets',
  'auth',
  'authorize',
  'avatars',
  'call',
  'collaboration',
  'files',
  'forgot-password',
  'health',
  'hooks',
  'invite',
  'livekit',
  'mcp',
  'new',
  'oauth',
  'reset-password',
  'rpc',
  'rtc',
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

const Workspace = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  logoId: z.uuid().nullable(),
  transcriptsAllowed: z.boolean(),
  transcriptRetentionDays: z.number().int().nullable(),
  role: Role,
});

const Name = name(100);

const workspaceColumns = {
  id: table.id,
  name: table.name,
  slug: table.slug,
  logoId: sql<string | null>`${table.logo}->>'id'`,
  transcriptsAllowed: table.transcriptsAllowed,
  transcriptRetentionDays: table.transcriptRetentionDays,
};

async function findWorkspace(db: Database, workspaceId: string, userId: string) {
  const [workspace] = await db
    .select({ ...workspaceColumns, role: members.role })
    .from(members)
    .innerJoin(table, eq(table.id, members.workspaceId))
    .where(and(eq(members.userId, userId), eq(table.id, workspaceId)));
  if (!workspace) throw new ORPCError('NOT_FOUND');
  return workspace;
}

async function replaceLogo(
  services: Services,
  actorId: string,
  workspaceId: string,
  logo: StoredImage | null,
) {
  const previous = await services.events.write(actorId, async (tx, emit) => {
    const [current] = await tx
      .select({ logo: table.logo })
      .from(table)
      .where(eq(table.id, workspaceId))
      .for('update');
    await tx.update(table).set({ logo, updatedAt: new Date() }).where(eq(table.id, workspaceId));
    emit(workspaceId, { type: 'workspace.updated', data: { workspaceId } });
    return current?.logo ?? null;
  });
  await discardImage(services, previous);
}

const WorkspaceId = z.object({ workspaceId: z.uuid() });

export const workspaces = {
  create: human
    .meta(openapi({ method: 'POST', path: '/workspaces', summary: 'Create a workspace' }))
    .input(z.object({ name: Name, slug: Slug }))
    .output(Workspace)
    .handler(({ input, context }) =>
      context.events.write(context.actor.id, async (tx, emit) => {
        const [workspace] = await tx
          .insert(table)
          .values(input)
          .onConflictDoNothing()
          .returning(workspaceColumns);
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
        .select({ ...workspaceColumns, role: members.role })
        .from(members)
        .innerJoin(table, eq(table.id, members.workspaceId))
        .where(eq(members.userId, context.actor.id))
        .orderBy(asc(table.name)),
    ),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/workspaces/{workspaceId}',
        summary: 'Change a workspace’s name, address or call transcripts',
        description:
          'Owners and admins only. Changing `slug` changes every link to the workspace. `transcriptRetentionDays` null keeps transcripts until the call is deleted.',
      }),
    )
    .input(
      WorkspaceId.extend({
        name: Name.optional(),
        slug: Slug.optional(),
        transcriptsAllowed: z.boolean().optional(),
        transcriptRetentionDays: z.number().int().min(1).max(3650).nullable().optional(),
      }),
    )
    .output(Workspace)
    .handler(async ({ input, context }) => {
      await requireManager(context.db, input.workspaceId, context.actor.id);
      const { workspaceId, ...values } = input;
      if (Object.keys(values).length > 0)
        await context.events.write(context.actor.id, async (tx, emit) => {
          const [taken] = values.slug
            ? await tx
                .select({ id: table.id })
                .from(table)
                .where(and(eq(table.slug, values.slug), ne(table.id, workspaceId)))
            : [];
          if (taken) throw new ORPCError('CONFLICT', { message: 'This address is taken' });
          await tx
            .update(table)
            .set({ ...values, updatedAt: new Date() })
            .where(eq(table.id, workspaceId));
          emit(workspaceId, { type: 'workspace.updated', data: { workspaceId } });
        });
      return findWorkspace(context.db, workspaceId, context.actor.id);
    }),

  setLogo: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/workspaces/{workspaceId}/logo',
        summary: 'Set the workspace logo',
        description:
          'Owners and admins only. A PNG, JPEG, WebP or GIF image up to 2 MB, sent as multipart form data.',
      }),
    )
    .input(WorkspaceId.extend({ file: z.file() }))
    .output(Workspace)
    .handler(async ({ input, context }) => {
      await requireManager(context.db, input.workspaceId, context.actor.id);
      const logo = await storeImage(context, input.file);
      await replaceLogo(context, context.actor.id, input.workspaceId, logo);
      return findWorkspace(context.db, input.workspaceId, context.actor.id);
    }),

  removeLogo: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/workspaces/{workspaceId}/logo',
        summary: 'Remove the workspace logo',
      }),
    )
    .input(WorkspaceId)
    .output(Workspace)
    .handler(async ({ input, context }) => {
      await requireManager(context.db, input.workspaceId, context.actor.id);
      await replaceLogo(context, context.actor.id, input.workspaceId, null);
      return findWorkspace(context.db, input.workspaceId, context.actor.id);
    }),
};
