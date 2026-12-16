import { and, eq, inArray, isNull } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { z } from 'zod';
import { channels as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { byPosition, initialPositions, positionAmong } from '../../lib/ordering.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireOwnerOrManager } from '../workspaces/access.ts';
import { requireChannel, requireNotDirect, requireStandalone } from './access.ts';
import { Channel, ChannelId, findChannel, requireCategory } from './model.ts';

export async function channelPosition(
  tx: Database,
  workspaceId: string,
  categoryId: string | null,
  afterId: string | null | undefined,
  movingId?: string,
) {
  const siblings = await tx
    .select({ id: table.id, name: table.name, position: table.position })
    .from(table)
    .where(
      and(
        eq(table.workspaceId, workspaceId),
        inArray(table.kind, ['public', 'private']),
        isNull(table.archivedAt),
        categoryId ? eq(table.categoryId, categoryId) : isNull(table.categoryId),
      ),
    );
  if (siblings.every(({ position }) => position !== null))
    return positionAmong(siblings as { id: string; position: string }[], afterId, movingId);

  const ordered = siblings.toSorted(
    (a, b) =>
      (a.position === null ? 1 : 0) - (b.position === null ? 1 : 0) ||
      byPosition({ position: a.position ?? '' }, { position: b.position ?? '' }) ||
      (a.name ?? '').localeCompare(b.name ?? ''),
  );
  const keys = initialPositions(ordered.length);
  const placed = ordered.map(({ id }, index) => ({ id, position: keys[index]! }));
  for (const { id, position } of placed)
    await tx.update(table).set({ position }).where(eq(table.id, id));
  return positionAmong(placed, afterId, movingId);
}

export const move = authenticated
  .meta(
    openapi({
      method: 'POST',
      path: '/channels/{channelId}/move',
      summary: 'Move a channel to a category or reorder it',
      description:
        'A null categoryId means uncategorized. Places it after afterId, first when afterId is null, or last when it is left out. Only the creator or workspace admins can move a channel.',
    }),
  )
  .input(
    ChannelId.extend({
      categoryId: z.uuid().nullable(),
      afterId: z.uuid().nullable().optional(),
    }),
  )
  .output(Channel)
  .handler(async ({ input, context }) => {
    const channel = await requireChannel(context.db, input.channelId, context.actor.id);
    requireStandalone(channel);
    requireNotDirect(channel, 'Direct conversations have no category');
    requireOwnerOrManager(
      channel.createdBy,
      context.actor.id,
      channel.role,
      'Only the creator or workspace admins can move a channel',
    );
    if (input.categoryId) await requireCategory(context.db, input.categoryId, channel.workspaceId);

    return context.events.write(context.actor.id, async (tx, emit) => {
      const position = await channelPosition(
        tx,
        channel.workspaceId,
        input.categoryId,
        input.afterId,
        channel.id,
      );
      await tx
        .update(table)
        .set({ categoryId: input.categoryId, position })
        .where(eq(table.id, channel.id));
      emit(
        channel.workspaceId,
        { type: 'channel.updated', data: { channelId: channel.id } },
        { channelId: channel.id },
      );
      return findChannel(tx, channel.id, context.actor.id);
    });
  });
