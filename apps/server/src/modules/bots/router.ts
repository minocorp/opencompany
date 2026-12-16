import { and, asc, eq, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botBlocks, botManifests, bots as table, members, users } from '@opencompany/db/schema';
import { audit } from '../../audit.ts';
import { generateToken } from '../../auth/token.ts';
import { publicLookup } from '../../lib/addresses.ts';
import { authenticated } from '../../orpc/base.ts';
import { replaceAvatar, storeImage } from '../users/avatar.ts';
import { announceProfile } from '../users/profile.ts';
import { requireManager, requireMember } from '../workspaces/access.ts';
import { requireManagedBot } from './access.ts';
import { apps } from './apps.ts';
import { blocks } from './blocks.ts';
import { deliveries } from './deliveries.ts';
import { keys } from './keys.ts';
import { manifests } from './manifests.ts';
import { Bot, BotDetails, BotId, findDetails, Limits } from './model.ts';
import { DailyUsage, usageOf } from './usage.ts';

const ListedBot = Bot.extend({ blocked: z.boolean(), home: z.string().nullable() });

const WebhookUrl = z
  .url({ protocol: /^https?$/, normalize: true })
  .max(2000)
  .nullable();

const newSecret = () => generateToken('ocs_');

async function requirePublicEventUrl(url: string) {
  if (!(await publicLookup(new URL(url).hostname).catch(() => null)))
    throw new ORPCError('BAD_REQUEST', {
      message:
        'The event URL must resolve to a public address. To allow private addresses, set BOT_EVENT_URLS=any on the server.',
    });
}

export const bots = {
  ...blocks,
  ...apps,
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
    .output(z.array(ListedBot))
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
          blocked: sql<boolean>`${botBlocks.userId} is not null`,
          home: sql<string | null>`${botManifests.manifest}->'home'->>'resourceUri'`,
        })
        .from(table)
        .innerJoin(users, eq(users.id, table.userId))
        .leftJoin(botManifests, eq(botManifests.id, table.manifestId))
        .leftJoin(
          botBlocks,
          and(eq(botBlocks.botId, table.userId), eq(botBlocks.userId, context.actor.id)),
        )
        .where(eq(table.workspaceId, input.workspaceId))
        .orderBy(asc(users.name));
    }),

  get: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/bots/{botId}',
        summary: 'Get a bot with its settings',
        description:
          'Only workspace owners and admins can see a bot’s settings, event secret included.',
      }),
    )
    .input(BotId)
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      return findDetails(context, input.botId);
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/bots/{botId}',
        summary: 'Change a bot',
        description:
          'Set webhookUrl to receive events and tool calls as signed POST requests while the bot has no gateway connection. Unless the server sets BOT_EVENT_URLS=any, the URL must resolve to a public address.',
      }),
    )
    .input(
      BotId.extend({
        name: z.string().trim().min(1).max(100).optional(),
        description: z.string().trim().max(500).optional(),
        webhookUrl: WebhookUrl.optional(),
        limits: Limits.partial().optional(),
      }),
    )
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      if (input.webhookUrl && context.botEventUrls === 'public')
        await requirePublicEventUrl(input.webhookUrl);
      await context.events.write(context.actor.id, async (tx, emit) => {
        const [current] = await tx
          .select({ webhookSecret: table.webhookSecret })
          .from(table)
          .where(eq(table.userId, input.botId));
        await tx
          .update(table)
          .set({
            description: input.description,
            webhookUrl: input.webhookUrl,
            ...input.limits,
            ...(input.webhookUrl && !current?.webhookSecret && { webhookSecret: newSecret() }),
          })
          .where(eq(table.userId, input.botId));
        if (input.name !== undefined) {
          await tx.update(users).set({ name: input.name }).where(eq(users.id, input.botId));
          await announceProfile(tx, emit, input.botId);
        }
      });
      return findDetails(context, input.botId);
    }),

  usage: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/bots/{botId}/usage',
        summary: "A bot's usage by day (UTC)",
        description:
          'API calls, events, runs with their time and reported LLM tokens and cost, and time in calls.',
      }),
    )
    .input(BotId.extend({ days: z.coerce.number().int().min(1).max(90).default(14) }))
    .output(z.array(DailyUsage))
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.bots.usage.flush();
      return usageOf(context.db, input.botId, input.days);
    }),

  regenerateSecret: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/bots/{botId}/secret',
        summary: "Replace a bot's webhook secret",
        description: 'Requests are signed with the new secret right away.',
      }),
    )
    .input(BotId)
    .output(BotDetails)
    .handler(async ({ input, context }) => {
      const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.db
        .update(table)
        .set({ webhookSecret: newSecret() })
        .where(eq(table.userId, input.botId));
      await audit(context.db, {
        workspaceId,
        actorId: context.actor.id,
        botId: input.botId,
        action: 'bots.secret.regenerated',
      });
      return findDetails(context, input.botId);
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
      return findDetails(context, input.botId);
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
      return findDetails(context, input.botId);
    }),

  manifest: manifests,

  deliveries,

  delete: authenticated
    .meta(openapi({ method: 'DELETE', path: '/bots/{botId}', summary: 'Delete a bot' }))
    .input(BotId)
    .handler(async ({ input, context }) => {
      const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx.delete(users).where(eq(users.id, input.botId));
        emit(workspaceId, { type: 'bot.deleted', data: { botId: input.botId } });
      });
      await context.bots.revoke(input.botId, null);
    }),

  keys,
};
