import { asc, eq, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botCommands, bots as table, members, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import {
  ApiKey,
  CreatedApiKey,
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from '../../auth/api-keys.ts';
import { generateToken } from '../../auth/token.ts';
import { authenticated } from '../../orpc/base.ts';
import { replaceAvatar, storeImage } from '../users/avatar.ts';
import { announceProfile } from '../users/profile.ts';
import { Command, CommandDefinition } from './commands.ts';
import { requireManager, requireMember } from '../workspaces/access.ts';

const Bot = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  description: z.string(),
  avatarId: z.uuid().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.date(),
});

const BotId = z.object({ botId: z.uuid() });

const BotDetails = Bot.extend({
  eventUrl: z.string().nullable(),
  eventSecret: z.string().nullable(),
  commands: z.array(Command),
});

const EventUrl = z
  .url({ protocol: /^https?$/, normalize: true })
  .max(2000)
  .nullable();

const newSecret = () => generateToken('ocs_');

async function findDetails(db: Database, botId: string): Promise<z.infer<typeof BotDetails>> {
  const [bot] = await db
    .select({
      id: table.userId,
      workspaceId: table.workspaceId,
      name: users.name,
      description: table.description,
      createdBy: table.createdBy,
      createdAt: table.createdAt,
      avatarId: sql<string | null>`${users.avatar}->>'id'`,
      eventUrl: table.eventUrl,
      eventSecret: table.eventSecret,
    })
    .from(table)
    .innerJoin(users, eq(users.id, table.userId))
    .where(eq(table.userId, botId));
  if (!bot) throw new ORPCError('NOT_FOUND');
  const commands = await db
    .select({
      botId: botCommands.botId,
      name: botCommands.name,
      description: botCommands.description,
      options: botCommands.options,
    })
    .from(botCommands)
    .where(eq(botCommands.botId, botId))
    .orderBy(asc(botCommands.position));
  return { ...bot, commands };
}

export const bots = {
  create: authenticated
    .meta(
      openapi({ method: 'POST', path: '/workspaces/{workspaceId}/bots', summary: 'Create a bot' }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(500).default(''),
      }),
    )
    .output(Bot)
    .handler(async ({ input: { workspaceId, name, description }, context }) => {
      await requireManager(context.db, workspaceId, context.actor.id);
      return context.events.write(context.actor.id, async (tx, emit) => {
        const [user] = await tx
          .insert(users)
          .values({ kind: 'bot', name })
          .returning({ id: users.id });
        const [bot] = await tx
          .insert(table)
          .values({ userId: user!.id, workspaceId, description, createdBy: context.actor.id })
          .returning();
        await tx.insert(members).values({ workspaceId, userId: user!.id, role: 'member' });
        emit(workspaceId, { type: 'bot.created', data: { botId: user!.id, name } });
        return {
          id: bot!.userId,
          workspaceId,
          name,
          description,
          avatarId: null,
          createdBy: bot!.createdBy,
          createdAt: bot!.createdAt,
        };
      });
    }),

  list: authenticated
    .meta(openapi({ method: 'GET', path: '/workspaces/{workspaceId}/bots', summary: 'List bots' }))
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Bot))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select({
          id: table.userId,
          workspaceId: table.workspaceId,
          name: users.name,
          description: table.description,
          avatarId: sql<string | null>`${users.avatar}->>'id'`,
          createdBy: table.createdBy,
          createdAt: table.createdAt,
        })
        .from(table)
        .innerJoin(users, eq(users.id, table.userId))
        .where(eq(table.workspaceId, input.workspaceId))
        .orderBy(asc(users.name));
    }),

  get: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/bots/{botId}',
        summary: 'Get a bot with its settings',
        description: 'Only workspace admins can see the event secret.',
      }),
    )
    .input(BotId)
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      return findDetails(context.db, input.botId);
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/bots/{botId}',
        summary: 'Change a bot',
        description:
          'Set eventUrl to receive mentions, direct messages, assigned issues and commands as signed POST requests.',
      }),
    )
    .input(
      BotId.extend({
        name: z.string().trim().min(1).max(100).optional(),
        description: z.string().trim().max(500).optional(),
        eventUrl: EventUrl.optional(),
      }),
    )
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        const [current] = await tx
          .select({ eventSecret: table.eventSecret })
          .from(table)
          .where(eq(table.userId, input.botId));
        await tx
          .update(table)
          .set({
            description: input.description,
            eventUrl: input.eventUrl,
            ...(input.eventUrl && !current?.eventSecret && { eventSecret: newSecret() }),
          })
          .where(eq(table.userId, input.botId));
        if (input.name !== undefined) {
          await tx.update(users).set({ name: input.name }).where(eq(users.id, input.botId));
          await announceProfile(tx, emit, input.botId);
        }
      });
      return findDetails(context.db, input.botId);
    }),

  regenerateSecret: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/bots/{botId}/secret',
        summary: "Replace a bot's event secret",
        description: 'Requests are signed with the new secret right away.',
      }),
    )
    .input(BotId)
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.db
        .update(table)
        .set({ eventSecret: newSecret() })
        .where(eq(table.userId, input.botId));
      return findDetails(context.db, input.botId);
    }),

  setAvatar: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/bots/{botId}/avatar',
        summary: "Set a bot's avatar",
        description: 'A PNG, JPEG, WebP or GIF image up to 2 MB, sent as multipart form data.',
      }),
    )
    .input(BotId.extend({ file: z.file() }))
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      const avatar = await storeImage(context, input.file);
      await replaceAvatar(context, context.actor.id, input.botId, avatar);
      return findDetails(context.db, input.botId);
    }),

  removeAvatar: authenticated
    .meta(
      openapi({ method: 'DELETE', path: '/bots/{botId}/avatar', summary: "Remove a bot's avatar" }),
    )
    .input(BotId)
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      await replaceAvatar(context, context.actor.id, input.botId, null);
      return findDetails(context.db, input.botId);
    }),

  setCommands: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/bots/me/commands',
        summary: 'Register your slash commands',
        description:
          'Call it with a bot key, usually when the bot starts. It replaces every command the bot had.',
      }),
    )
    .input(
      z.object({
        commands: z
          .array(CommandDefinition)
          .max(50)
          .refine(
            (commands) => new Set(commands.map(({ name }) => name)).size === commands.length,
            'Command names must be unique',
          ),
      }),
    )
    .output(z.array(Command))
    .handler(async ({ input, context }) => {
      if (context.actor.kind !== 'bot')
        throw new ORPCError('FORBIDDEN', { message: 'Only bots register commands' });
      await context.db.transaction(async (tx) => {
        await tx.delete(botCommands).where(eq(botCommands.botId, context.actor.id));
        if (input.commands.length > 0)
          await tx.insert(botCommands).values(
            input.commands.map((command, position) => ({
              ...command,
              botId: context.actor.id,
              position,
            })),
          );
      });
      return (await findDetails(context.db, context.actor.id)).commands;
    }),

  delete: authenticated
    .meta(openapi({ method: 'DELETE', path: '/bots/{botId}', summary: 'Delete a bot' }))
    .input(BotId)
    .handler(async ({ input, context }) => {
      const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.delete(users).where(eq(users.id, input.botId));
        emit(workspaceId, { type: 'bot.deleted', data: { botId: input.botId } });
      });
    }),

  keys: {
    create: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/bots/{botId}/keys',
          summary: 'Create an API key for a bot',
        }),
      )
      .input(BotId.extend({ name: z.string().trim().min(1).max(100) }))
      .output(CreatedApiKey)
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        return createApiKey(context.db, input.botId, input.name);
      }),

    list: authenticated
      .meta(
        openapi({ method: 'GET', path: '/bots/{botId}/keys', summary: "List a bot's API keys" }),
      )
      .input(BotId)
      .output(z.array(ApiKey))
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        return listApiKeys(context.db, input.botId);
      }),

    revoke: authenticated
      .meta(
        openapi({
          method: 'DELETE',
          path: '/bots/{botId}/keys/{keyId}',
          summary: "Revoke a bot's API key",
        }),
      )
      .input(BotId.extend({ keyId: z.uuid() }))
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        if (!(await revokeApiKey(context.db, input.botId, input.keyId)))
          throw new ORPCError('NOT_FOUND');
      }),
  },
};

async function requireManagedBot(db: Database, botId: string, userId: string) {
  const [bot] = await db
    .select({ workspaceId: table.workspaceId })
    .from(table)
    .where(eq(table.userId, botId));
  if (!bot) throw new ORPCError('NOT_FOUND');
  await requireManager(db, bot.workspaceId, userId);
  return bot.workspaceId;
}
