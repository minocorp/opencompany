import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  botCommands,
  channelMembers,
  commandInvocations,
  presences,
  users,
} from '@opencompany/db/schema';
import { authenticated } from '../../orpc/base.ts';
import { isAttached, requireChannel, requireJoined } from '../channels/access.ts';
import { requireThreadRoot } from '../messages/access.ts';
import { Arguments, checkArguments, Command } from '../bots/commands.ts';

const AvailableCommand = Command.extend({ botName: z.string() });

export const commands = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/channels/{channelId}/commands',
        summary: 'List the slash commands you can use in a channel',
        description: 'Commands come from the bots that are members of the channel.',
      }),
    )
    .input(z.object({ channelId: z.uuid() }))
    .output(z.array(AvailableCommand))
    .handler(async ({ input, context }) => {
      await requireChannel(context.db, input.channelId, context.actor.id);
      return context.db
        .select({
          botId: botCommands.botId,
          botName: users.name,
          name: botCommands.name,
          description: botCommands.description,
          options: botCommands.options,
        })
        .from(botCommands)
        .innerJoin(
          channelMembers,
          and(
            eq(channelMembers.userId, botCommands.botId),
            eq(channelMembers.channelId, input.channelId),
          ),
        )
        .innerJoin(users, eq(users.id, botCommands.botId))
        .orderBy(asc(botCommands.name), asc(users.name));
    }),

  invoke: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/commands',
        summary: "Run a bot's slash command",
        description:
          'The bot receives it through its event URL or event stream. reachable is false when the bot has neither.',
      }),
    )
    .input(
      z.object({
        channelId: z.uuid(),
        threadId: z.uuid().optional(),
        botId: z.uuid(),
        name: z.string(),
        arguments: Arguments.default({}),
      }),
    )
    .output(z.object({ invocationId: z.uuid(), reachable: z.boolean() }))
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      if (isAttached(channel.kind))
        throw new ORPCError('BAD_REQUEST', { message: 'Commands run in channels' });
      if (input.threadId) await requireThreadRoot(context.db, input.threadId, channel.id);
      const [command] = await context.db
        .select({ options: botCommands.options })
        .from(botCommands)
        .innerJoin(
          channelMembers,
          and(
            eq(channelMembers.userId, botCommands.botId),
            eq(channelMembers.channelId, channel.id),
          ),
        )
        .where(and(eq(botCommands.botId, input.botId), eq(botCommands.name, input.name)));
      if (!command) throw new ORPCError('NOT_FOUND', { message: 'No such command here' });
      const checked = await checkArguments(context.db, command.options, input.arguments, {
        workspaceId: channel.workspaceId,
        userId: context.actor.id,
      });

      const invocation = await context.events.write(context.actor.id, async (tx, emit) => {
        const [created] = await tx
          .insert(commandInvocations)
          .values({
            botId: input.botId,
            userId: context.actor.id,
            channelId: channel.id,
            threadId: input.threadId ?? null,
            name: input.name,
            arguments: checked,
          })
          .returning({
            id: commandInvocations.id,
            botId: commandInvocations.botId,
            userId: commandInvocations.userId,
            channelId: commandInvocations.channelId,
            threadId: commandInvocations.threadId,
            name: commandInvocations.name,
            arguments: commandInvocations.arguments,
          });
        emit(
          channel.workspaceId,
          { type: 'command.invoked', data: { invocation: created! } },
          { recipientId: input.botId },
        );
        return created!;
      });

      const delivered = await context.botEvents.command({
        ...invocation,
        workspaceId: channel.workspaceId,
      });
      const [online] = await context.db
        .select({ userId: presences.userId })
        .from(presences)
        .where(
          and(
            eq(presences.workspaceId, channel.workspaceId),
            eq(presences.userId, input.botId),
            gt(presences.expiresAt, sql`now()`),
          ),
        )
        .limit(1);
      return { invocationId: invocation.id, reachable: delivered || Boolean(online) };
    }),
};
