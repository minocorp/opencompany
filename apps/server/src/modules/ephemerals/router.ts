import { and, asc, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { Ui } from '@opencompany/protocol/catalog';
import { ephemeralMessages as table } from '@opencompany/db/schema';
import { authenticated, requireBotActor } from '../../orpc/base.ts';
import { requireChannel, requireJoined } from '../channels/access.ts';
import { requireThreadRoot } from '../messages/access.ts';
import { checkUi, requireOwnCall } from '../messages/bot-content.ts';
import { Ephemeral, ephemeralColumns, isCurrent } from './model.ts';

export const ephemerals = {
  send: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/ephemerals',
        summary: 'Send a message only one person sees',
        description:
          'Bots use it for help, errors, confirmations and private forms. The person can dismiss it; it is gone after a day.',
      }),
    )
    .input(
      z.object({
        channelId: z.uuid(),
        threadId: z.uuid().optional(),
        recipientId: z.uuid(),
        body: z.string().trim().min(1).max(40_000),
        ui: Ui.optional(),
        callId: z.uuid().optional(),
      }),
    )
    .output(Ephemeral)
    .handler(async ({ input, context }) => {
      requireBotActor(context.actor, 'Only bots send private replies');
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      await requireChannel(context.db, channel.id, input.recipientId);
      if (input.threadId) await requireThreadRoot(context.db, input.threadId, channel.id);
      if (input.callId) await requireOwnCall(context.db, context.actor, input.callId, channel.id);
      const ui = input.ui ? await checkUi(context.db, context.actor, input.ui) : null;
      return sendEphemeral(context, {
        workspaceId: channel.workspaceId,
        channelId: channel.id,
        threadId: input.threadId ?? null,
        recipientId: input.recipientId,
        authorId: context.actor.id,
        body: input.body,
        ui,
        callId: input.callId ?? null,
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
        .where(
          and(
            eq(table.channelId, input.channelId),
            eq(table.recipientId, context.actor.id),
            isCurrent(),
          ),
        )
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

type Context = Parameters<Parameters<typeof authenticated.handler>[0]>[0]['context'];

export async function sendEphemeral(
  context: Pick<Context, 'events'>,
  ephemeral: {
    workspaceId: string;
    channelId: string;
    threadId: string | null;
    recipientId: string;
    authorId: string;
    body: string;
    ui: z.core.util.JSONType | null;
    callId: string | null;
  },
) {
  return context.events.write(ephemeral.authorId, async (tx, emit) => {
    const [created] = await tx
      .insert(table)
      .values({
        channelId: ephemeral.channelId,
        threadId: ephemeral.threadId,
        recipientId: ephemeral.recipientId,
        authorId: ephemeral.authorId,
        callId: ephemeral.callId,
        body: ephemeral.body,
        ui: ephemeral.ui as Record<string, z.core.util.JSONType> | null,
      })
      .returning({ id: table.id });
    const [stored] = await tx.select(ephemeralColumns).from(table).where(eq(table.id, created!.id));
    emit(
      ephemeral.workspaceId,
      {
        type: 'ephemeral.created',
        data: { ephemeralId: stored!.id, channelId: ephemeral.channelId },
      },
      { recipientId: ephemeral.recipientId },
    );
    return stored!;
  });
}
