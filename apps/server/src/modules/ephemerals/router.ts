import { and, asc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { commandInvocations, ephemeralMessages as table } from '@opencompany/db/schema';
import { authenticated } from '../../orpc/base.ts';
import { requireChannel, requireJoined } from '../channels/access.ts';
import { requireThreadRoot } from '../messages/access.ts';
import { Ephemeral, ephemeralColumns } from './model.ts';

export const ephemerals = {
  send: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/ephemerals',
        summary: 'Send a message only one person sees',
        description:
          'Bots use it for command help, errors and confirmations. The person can dismiss it.',
      }),
    )
    .input(
      z.object({
        channelId: z.uuid(),
        threadId: z.uuid().optional(),
        recipientId: z.uuid(),
        body: z.string().trim().min(1).max(40_000),
        invocationId: z.uuid().optional(),
      }),
    )
    .output(Ephemeral)
    .handler(async ({ input, context }) => {
      if (context.actor.kind !== 'bot')
        throw new ORPCError('FORBIDDEN', { message: 'Only bots send private replies' });
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      await requireChannel(context.db, channel.id, input.recipientId);
      if (input.threadId) await requireThreadRoot(context.db, input.threadId, channel.id);
      if (input.invocationId)
        await requireOwnInvocation(context.db, input.invocationId, context.actor.id, channel.id);

      return context.events.write(context.actor.id, async (tx, emit) => {
        const [created] = await tx
          .insert(table)
          .values({
            channelId: channel.id,
            threadId: input.threadId ?? null,
            recipientId: input.recipientId,
            authorId: context.actor.id,
            invocationId: input.invocationId ?? null,
            body: input.body,
          })
          .returning({ id: table.id });
        const [ephemeral] = await tx
          .select(ephemeralColumns)
          .from(table)
          .where(eq(table.id, created!.id));
        emit(
          channel.workspaceId,
          {
            type: 'ephemeral.created',
            data: { ephemeralId: ephemeral!.id, channelId: channel.id },
          },
          { recipientId: input.recipientId },
        );
        return ephemeral!;
      });
    }),

  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/channels/{channelId}/ephemerals',
        summary: 'List the private replies you have in a channel',
      }),
    )
    .input(z.object({ channelId: z.uuid() }))
    .output(z.array(Ephemeral))
    .handler(async ({ input, context }) => {
      await requireChannel(context.db, input.channelId, context.actor.id);
      return context.db
        .select(ephemeralColumns)
        .from(table)
        .where(and(eq(table.channelId, input.channelId), eq(table.recipientId, context.actor.id)))
        .orderBy(asc(table.id));
    }),

  dismiss: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/ephemerals/{ephemeralId}',
        summary: 'Dismiss a private reply',
      }),
    )
    .input(z.object({ ephemeralId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const [ephemeral] = await context.db
        .select({ channelId: table.channelId })
        .from(table)
        .where(and(eq(table.id, input.ephemeralId), eq(table.recipientId, context.actor.id)));
      if (!ephemeral) throw new ORPCError('NOT_FOUND');
      const channel = await requireChannel(context.db, ephemeral.channelId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.delete(table).where(eq(table.id, input.ephemeralId));
        emit(
          channel.workspaceId,
          {
            type: 'ephemeral.deleted',
            data: { ephemeralId: input.ephemeralId, channelId: channel.id },
          },
          { recipientId: context.actor.id },
        );
      });
    }),
};

export async function requireOwnInvocation(
  db: Parameters<typeof requireChannel>[0],
  invocationId: string,
  botId: string,
  channelId?: string,
) {
  const [invocation] = await db
    .select({ channelId: commandInvocations.channelId })
    .from(commandInvocations)
    .where(and(eq(commandInvocations.id, invocationId), eq(commandInvocations.botId, botId)));
  if (!invocation || (channelId && invocation.channelId !== channelId))
    throw new ORPCError('BAD_REQUEST', { message: 'Reply to a command sent to you' });
}
