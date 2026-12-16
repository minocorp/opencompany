import { and, eq, exists, inArray, isNull } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { channelCategories as table, channels } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { byPosition, positionAmong } from '../../lib/ordering.ts';
import { name } from '../../lib/text.ts';
import { authenticated } from '../../orpc/base.ts';
import { isManagerRole, requireManager, requireMember } from '../workspaces/access.ts';
import { visibleTo } from './access.ts';

const Category = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  position: z.string(),
});

const Name = name(50);

const CategoryId = z.object({ categoryId: z.uuid() });

const columns = {
  id: table.id,
  workspaceId: table.workspaceId,
  name: table.name,
  position: table.position,
};

async function managedCategory(db: Database, categoryId: string, userId: string) {
  const [category] = await db.select(columns).from(table).where(eq(table.id, categoryId));
  if (!category) throw new ORPCError('NOT_FOUND');
  await requireManager(db, category.workspaceId, userId);
  return category;
}

async function siblingsOf(db: Database, workspaceId: string) {
  return db
    .select({ id: table.id, position: table.position })
    .from(table)
    .where(eq(table.workspaceId, workspaceId));
}

function emitChanged(emit: Emit, workspaceId: string, categoryId: string) {
  emit(workspaceId, { type: 'category.changed', data: { categoryId } });
}

export const categories = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/categories',
        summary: 'List channel categories',
        description:
          'Admins see every category. Others see the categories holding a channel they can see.',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Category))
    .handler(async ({ input, context }) => {
      const role = await requireMember(context.db, input.workspaceId, context.actor.id);
      const visible = context.db
        .select({ id: channels.id })
        .from(channels)
        .where(
          and(
            eq(channels.categoryId, table.id),
            isNull(channels.archivedAt),
            inArray(channels.kind, ['public', 'private']),
            visibleTo(context.actor.id),
          ),
        );
      const rows = await context.db
        .select(columns)
        .from(table)
        .where(
          and(
            eq(table.workspaceId, input.workspaceId),
            isManagerRole(role) ? undefined : exists(visible),
          ),
        );
      return rows.toSorted(byPosition);
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/categories',
        summary: 'Create a channel category',
      }),
    )
    .input(z.object({ workspaceId: z.uuid(), name: Name }))
    .output(Category)
    .handler(async ({ input, context }) => {
      await requireManager(context.db, input.workspaceId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const position = positionAmong(await siblingsOf(tx, input.workspaceId), undefined);
        const [category] = await tx
          .insert(table)
          .values({ ...input, position })
          .returning(columns);
        emitChanged(emit, input.workspaceId, category!.id);
        return category!;
      });
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/categories/{categoryId}',
        summary: 'Rename a channel category',
      }),
    )
    .input(CategoryId.extend({ name: Name }))
    .output(Category)
    .handler(async ({ input, context }) => {
      const category = await managedCategory(context.db, input.categoryId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [updated] = await tx
          .update(table)
          .set({ name: input.name })
          .where(eq(table.id, category.id))
          .returning(columns);
        emitChanged(emit, category.workspaceId, category.id);
        return updated!;
      });
    }),

  move: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/categories/{categoryId}/move',
        summary: 'Reorder a channel category',
        description: 'Places it after the given category, or first when afterId is null.',
      }),
    )
    .input(CategoryId.extend({ afterId: z.uuid().nullable() }))
    .output(Category)
    .handler(async ({ input, context }) => {
      const category = await managedCategory(context.db, input.categoryId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const position = positionAmong(
          await siblingsOf(tx, category.workspaceId),
          input.afterId,
          category.id,
        );
        const [moved] = await tx
          .update(table)
          .set({ position })
          .where(eq(table.id, category.id))
          .returning(columns);
        emitChanged(emit, category.workspaceId, category.id);
        return moved!;
      });
    }),

  delete: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/categories/{categoryId}',
        summary: 'Delete a channel category',
        description: 'Its channels stay and move back to the uncategorized list.',
      }),
    )
    .input(CategoryId)
    .handler(async ({ input, context }) => {
      const category = await managedCategory(context.db, input.categoryId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        const moved = await tx
          .update(channels)
          .set({ categoryId: null, position: null })
          .where(eq(channels.categoryId, category.id))
          .returning({ id: channels.id });
        await tx.delete(table).where(eq(table.id, category.id));
        emitChanged(emit, category.workspaceId, category.id);
        for (const { id } of moved) {
          emit(
            category.workspaceId,
            { type: 'channel.updated', data: { channelId: id } },
            { channelId: id },
          );
        }
      });
    }),
};
