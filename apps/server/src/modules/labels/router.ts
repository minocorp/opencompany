import { and, asc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { labels as table } from '@opencompany/db/schema';
import { name } from '../../lib/text.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireManager, requireMember } from '../workspaces/access.ts';

const Label = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  color: z.string(),
});

const Color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a hex color such as #22c55e');

const columns = {
  id: table.id,
  workspaceId: table.workspaceId,
  name: table.name,
  color: table.color,
};

export const labels = {
  list: authenticated
    .meta(
      openapi({ method: 'GET', path: '/workspaces/{workspaceId}/labels', summary: 'List labels' }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Label))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select(columns)
        .from(table)
        .where(eq(table.workspaceId, input.workspaceId))
        .orderBy(asc(table.name));
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/labels',
        summary: 'Create a label',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        name: name(40),
        color: Color.default('#a1a1aa'),
      }),
    )
    .output(Label)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [label] = await tx
          .insert(table)
          .values(input)
          .onConflictDoNothing()
          .returning(columns);
        if (!label) throw new ORPCError('CONFLICT', { message: 'Label already exists' });
        emit(label.workspaceId, { type: 'label.created', data: { labelId: label.id } });
        return label;
      });
    }),

  delete: authenticated
    .meta(openapi({ method: 'DELETE', path: '/labels/{labelId}', summary: 'Delete a label' }))
    .input(z.object({ labelId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const [label] = await context.db
        .select({ workspaceId: table.workspaceId })
        .from(table)
        .where(eq(table.id, input.labelId));
      if (!label) throw new ORPCError('NOT_FOUND');
      await requireManager(context.db, label.workspaceId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx
          .delete(table)
          .where(and(eq(table.id, input.labelId), eq(table.workspaceId, label.workspaceId)));
        emit(label.workspaceId, { type: 'label.deleted', data: { labelId: input.labelId } });
      });
    }),
};
