import { and, eq, isNull, or, type SQL } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  channelMembers,
  channels,
  favorites as table,
  issues,
  teams,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { byPosition, positionAmong } from '../../lib/ordering.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireChannel } from '../channels/access.ts';
import { requireDocument } from '../documents/model.ts';
import { requireIssue } from '../issues/access.ts';
import { identifierOf } from '../issues/model.ts';
import { requireMember } from '../workspaces/access.ts';

const Favorite = z.object({
  id: z.uuid(),
  position: z.string(),
  channelId: z.uuid().nullable(),
  documentId: z.uuid().nullable(),
  issue: z
    .object({
      id: z.uuid(),
      identifier: z.string(),
      title: z.string(),
      teamId: z.uuid(),
      statusId: z.uuid(),
    })
    .nullable(),
});

const Target = z.union([
  z.object({ channelId: z.uuid() }),
  z.object({ documentId: z.uuid() }),
  z.object({ issueId: z.uuid() }),
]);

const FavoriteId = z.object({ favoriteId: z.uuid() });

function selectFavorites(db: Database, userId: string, condition: SQL) {
  return db
    .select({
      id: table.id,
      position: table.position,
      channelId: table.channelId,
      documentId: table.documentId,
      issueId: issues.id,
      identifier: identifierOf,
      title: issues.title,
      teamId: issues.teamId,
      statusId: issues.statusId,
    })
    .from(table)
    .leftJoin(channels, eq(channels.id, table.channelId))
    .leftJoin(
      channelMembers,
      and(eq(channelMembers.channelId, table.channelId), eq(channelMembers.userId, userId)),
    )
    .leftJoin(issues, eq(issues.id, table.issueId))
    .leftJoin(teams, eq(teams.id, issues.teamId))
    .where(
      and(
        eq(table.userId, userId),
        condition,
        or(
          isNull(table.channelId),
          and(
            isNull(channels.archivedAt),
            or(eq(channels.kind, 'public'), eq(channelMembers.userId, userId)),
          ),
        ),
      ),
    );
}

type Row = Awaited<ReturnType<typeof selectFavorites>>[number];

function present(row: Row): z.infer<typeof Favorite> {
  return {
    id: row.id,
    position: row.position,
    channelId: row.channelId,
    documentId: row.documentId,
    issue: row.issueId
      ? {
          id: row.issueId,
          identifier: row.identifier,
          title: row.title!,
          teamId: row.teamId!,
          statusId: row.statusId!,
        }
      : null,
  };
}

async function workspaceOf(db: Database, target: z.infer<typeof Target>, userId: string) {
  if ('channelId' in target) {
    const channel = await requireChannel(db, target.channelId, userId);
    if (!['public', 'private', 'direct'].includes(channel.kind))
      throw new ORPCError('BAD_REQUEST', { message: 'Favorite the item this belongs to instead' });
    return channel.workspaceId;
  }
  if ('documentId' in target)
    return (await requireDocument(db, target.documentId, userId)).workspaceId;
  return (await requireIssue(db, target.issueId, userId)).workspaceId;
}

async function ownFavorite(db: Database, favoriteId: string, userId: string) {
  const [favorite] = await db
    .select({ id: table.id, workspaceId: table.workspaceId })
    .from(table)
    .where(and(eq(table.id, favoriteId), eq(table.userId, userId)));
  if (!favorite) throw new ORPCError('NOT_FOUND');
  return favorite;
}

async function siblingsOf(db: Database, workspaceId: string, userId: string) {
  return db
    .select({ id: table.id, position: table.position })
    .from(table)
    .where(and(eq(table.workspaceId, workspaceId), eq(table.userId, userId)));
}

function emitChanged(emit: Emit, workspaceId: string, favoriteId: string, userId: string) {
  emit(workspaceId, { type: 'favorite.changed', data: { favoriteId } }, { recipientId: userId });
}

export const favorites = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/favorites',
        summary: 'List your favorites',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Favorite))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const rows = await selectFavorites(
        context.db,
        context.actor.id,
        eq(table.workspaceId, input.workspaceId),
      );
      return rows.toSorted(byPosition).map(present);
    }),

  add: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/favorites',
        summary: 'Add a channel, page or issue to your favorites',
        description: 'Adding something already in your favorites returns it unchanged.',
      }),
    )
    .input(Target)
    .output(Favorite)
    .handler(async ({ input, context }) => {
      const workspaceId = await workspaceOf(context.db, input, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const position = positionAmong(
          await siblingsOf(tx, workspaceId, context.actor.id),
          undefined,
        );
        const [created] = await tx
          .insert(table)
          .values({ ...input, workspaceId, userId: context.actor.id, position })
          .onConflictDoNothing()
          .returning({ id: table.id });
        const key =
          'channelId' in input
            ? eq(table.channelId, input.channelId)
            : 'documentId' in input
              ? eq(table.documentId, input.documentId)
              : eq(table.issueId, input.issueId);
        const [row] = await selectFavorites(tx, context.actor.id, key);
        if (created) emitChanged(emit, workspaceId, created.id, context.actor.id);
        return present(row!);
      });
    }),

  move: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/favorites/{favoriteId}/move',
        summary: 'Reorder a favorite',
        description: 'Places it after the given favorite, or first when afterId is null.',
      }),
    )
    .input(FavoriteId.extend({ afterId: z.uuid().nullable() }))
    .handler(async ({ input, context }) => {
      const favorite = await ownFavorite(context.db, input.favoriteId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        const position = positionAmong(
          await siblingsOf(tx, favorite.workspaceId, context.actor.id),
          input.afterId,
          favorite.id,
        );
        await tx.update(table).set({ position }).where(eq(table.id, favorite.id));
        emitChanged(emit, favorite.workspaceId, favorite.id, context.actor.id);
      });
    }),

  remove: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/favorites/{favoriteId}',
        summary: 'Remove a favorite',
      }),
    )
    .input(FavoriteId)
    .handler(async ({ input, context }) => {
      const favorite = await ownFavorite(context.db, input.favoriteId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.delete(table).where(eq(table.id, favorite.id));
        emitChanged(emit, favorite.workspaceId, favorite.id, context.actor.id);
      });
    }),
};
