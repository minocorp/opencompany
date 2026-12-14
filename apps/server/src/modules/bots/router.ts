import { and, asc, desc, eq, inArray, max, ne, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  botBlocks,
  botDeliveries,
  botManifests,
  bots as table,
  members,
  users,
  type JsonObject,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import {
  ApiKey,
  CreatedApiKey,
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from '../../auth/api-keys.ts';
import { generateToken } from '../../auth/token.ts';
import { audit } from '../../audit.ts';
import { authenticated, type Context } from '../../orpc/base.ts';
import * as queue from '../../bots/queue.ts';
import { replaceAvatar, storeImage } from '../users/avatar.ts';
import { announceProfile } from '../users/profile.ts';
import { apps } from './apps.ts';
import { blocks } from './blocks.ts';
import { DailyUsage, usageOf } from './usage.ts';
import { emptyManifest, Escalation, escalations, hashManifest, Manifest } from './manifest.ts';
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

const ListedBot = Bot.extend({ blocked: z.boolean(), home: z.string().nullable() });

const BotId = z.object({ botId: z.uuid() });

const ManifestVersion = z.object({
  id: z.uuid(),
  version: z.number().int(),
  hash: z.string(),
  status: z.enum(['pending', 'approved', 'rejected', 'superseded']),
  manifest: Manifest,
  submittedBy: z.uuid().nullable(),
  reviewedBy: z.uuid().nullable(),
  reviewedAt: z.date().nullable(),
  createdAt: z.date(),
});

const Limit = z.number().int().min(0).max(100_000_000).nullable();

const Limits = z.object({
  apiCallsPerDay: Limit,
  concurrentRuns: Limit,
  voiceMinutesPerDay: Limit,
});

const BotDetails = Bot.extend({
  webhookUrl: z.string().nullable(),
  webhookSecret: z.string().nullable(),
  manifest: ManifestVersion.nullable(),
  pending: ManifestVersion.nullable(),
  pendingEscalations: z.array(Escalation),
  online: z.boolean(),
  limits: Limits,
});

const WebhookUrl = z
  .url({ protocol: /^https?$/, normalize: true })
  .max(2000)
  .nullable();

const newSecret = () => generateToken('ocs_');

const manifestColumns = {
  id: botManifests.id,
  version: botManifests.version,
  hash: botManifests.hash,
  status: botManifests.status,
  manifest: botManifests.manifest,
  submittedBy: botManifests.submittedBy,
  reviewedBy: botManifests.reviewedBy,
  reviewedAt: botManifests.reviewedAt,
  createdAt: botManifests.createdAt,
};

const asVersion = (row: typeof botManifests.$inferSelect | undefined) =>
  row ? ManifestVersion.parse(row) : null;

async function findDetails(context: Context, botId: string): Promise<z.infer<typeof BotDetails>> {
  const [bot] = await context.db
    .select({
      id: table.userId,
      workspaceId: table.workspaceId,
      name: users.name,
      description: table.description,
      createdBy: table.createdBy,
      createdAt: table.createdAt,
      avatarId: sql<string | null>`${users.avatar}->>'id'`,
      webhookUrl: table.webhookUrl,
      webhookSecret: table.webhookSecret,
      manifestId: table.manifestId,
      apiCallsPerDay: table.apiCallsPerDay,
      concurrentRuns: table.concurrentRuns,
      voiceMinutesPerDay: table.voiceMinutesPerDay,
    })
    .from(table)
    .innerJoin(users, eq(users.id, table.userId))
    .where(eq(table.userId, botId));
  if (!bot) throw new ORPCError('NOT_FOUND');
  const { manifestId, apiCallsPerDay, concurrentRuns, voiceMinutesPerDay, ...details } = bot;
  const [active] = manifestId
    ? await context.db.select().from(botManifests).where(eq(botManifests.id, manifestId))
    : [];
  const [pending] = await context.db
    .select()
    .from(botManifests)
    .where(and(eq(botManifests.botId, botId), eq(botManifests.status, 'pending')))
    .orderBy(desc(botManifests.version))
    .limit(1);
  const current = asVersion(active);
  const waiting = asVersion(pending);
  return {
    ...details,
    manifest: current,
    pending: waiting,
    pendingEscalations: waiting
      ? escalations(current?.manifest ?? emptyManifest, waiting.manifest)
      : [],
    online: await context.bots.isOnline(botId),
    limits: { apiCallsPerDay, concurrentRuns, voiceMinutesPerDay },
  };
}

async function activeManifest(db: Database, botId: string) {
  const [row] = await db
    .select({ manifest: botManifests.manifest })
    .from(table)
    .innerJoin(botManifests, eq(botManifests.id, table.manifestId))
    .where(eq(table.userId, botId));
  return row ? Manifest.parse(row.manifest) : emptyManifest;
}

async function approve(
  context: Context,
  workspaceId: string,
  botId: string,
  manifestId: string,
  reviewerId: string | null,
) {
  await context.events.write(context.actor!.id, async (tx, emit) => {
    await tx
      .update(botManifests)
      .set({ status: 'superseded' })
      .where(
        and(
          eq(botManifests.botId, botId),
          inArray(botManifests.status, ['approved', 'pending']),
          ne(botManifests.id, manifestId),
        ),
      );
    await tx
      .update(botManifests)
      .set({ status: 'approved', reviewedBy: reviewerId, reviewedAt: new Date() })
      .where(eq(botManifests.id, manifestId));
    await tx.update(table).set({ manifestId }).where(eq(table.userId, botId));
    emit(workspaceId, { type: 'bot.updated', data: { botId } });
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
        description: 'Only workspace admins can see the event secret.',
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
          'Set webhookUrl to receive events and tool calls as signed POST requests while the bot has no gateway connection.',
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
      await requireManagedBot(context.db, input.botId, context.actor.id);
      await context.db
        .update(table)
        .set({ webhookSecret: newSecret() })
        .where(eq(table.userId, input.botId));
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

  manifest: {
    submit: authenticated
      .meta(
        openapi({
          method: 'PUT',
          path: '/bots/{botId}/manifest',
          summary: "Submit a bot's manifest",
          description:
            'The bot itself or a workspace admin can submit. Changes that widen what the bot can see or do wait for an admin to approve them; the approved version keeps running until then.',
        }),
      )
      .input(BotId.extend({ manifest: Manifest }))
      .output(ManifestVersion.extend({ escalations: z.array(Escalation) }))
      .handler(async ({ input, context }) => {
        const workspaceId = await workspaceOf(context.db, input.botId);
        const isBot = context.actor.id === input.botId;
        const role = isBot ? null : await requireMember(context.db, workspaceId, context.actor.id);
        if (!isBot && role === 'member')
          throw new ORPCError('FORBIDDEN', { message: 'Only the bot or an admin can do this' });
        const current = await activeManifest(context.db, input.botId);
        const hash = hashManifest(input.manifest);
        const [unchanged] = await context.db
          .select()
          .from(botManifests)
          .where(
            and(
              eq(botManifests.botId, input.botId),
              eq(botManifests.hash, hash),
              inArray(botManifests.status, ['approved', 'pending']),
            ),
          );
        if (unchanged) return { ...asVersion(unchanged)!, escalations: [] };
        const widened = escalations(current, input.manifest);
        const [latest] = await context.db
          .select({ version: max(botManifests.version) })
          .from(botManifests)
          .where(eq(botManifests.botId, input.botId));
        const [created] = await context.db
          .insert(botManifests)
          .values({
            botId: input.botId,
            version: (latest?.version ?? 0) + 1,
            hash,
            manifest: input.manifest as unknown as JsonObject,
            status: 'pending',
            submittedBy: context.actor.id,
          })
          .returning();
        await audit(context.db, {
          workspaceId,
          actorId: context.actor.id,
          botId: input.botId,
          action: 'bots.manifest.submitted',
          target: { manifestId: created!.id, version: created!.version },
        });
        if (widened.length === 0 || !isBot)
          await approve(
            context,
            workspaceId,
            input.botId,
            created!.id,
            isBot ? null : context.actor.id,
          );
        const [stored] = await context.db
          .select()
          .from(botManifests)
          .where(eq(botManifests.id, created!.id));
        return { ...asVersion(stored)!, escalations: widened };
      }),

    list: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/bots/{botId}/manifests',
          summary: "List a bot's manifests",
        }),
      )
      .input(BotId)
      .output(z.array(ManifestVersion))
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        const rows = await context.db
          .select(manifestColumns)
          .from(botManifests)
          .where(eq(botManifests.botId, input.botId))
          .orderBy(desc(botManifests.version))
          .limit(50);
        return rows.map((row) => ManifestVersion.parse(row));
      }),

    review: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/bots/{botId}/manifests/{manifestId}/review',
          summary: 'Approve or reject a manifest',
        }),
      )
      .input(BotId.extend({ manifestId: z.uuid(), decision: z.enum(['approve', 'reject']) }))
      .output(BotDetails)
      .handler(async ({ input, context }) => {
        const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
        const [manifest] = await context.db
          .select({ status: botManifests.status })
          .from(botManifests)
          .where(and(eq(botManifests.id, input.manifestId), eq(botManifests.botId, input.botId)));
        if (!manifest) throw new ORPCError('NOT_FOUND');
        if (manifest.status !== 'pending')
          throw new ORPCError('CONFLICT', { message: 'This manifest was already reviewed' });
        if (input.decision === 'approve')
          await approve(context, workspaceId, input.botId, input.manifestId, context.actor.id);
        else
          await context.db
            .update(botManifests)
            .set({ status: 'rejected', reviewedBy: context.actor.id, reviewedAt: new Date() })
            .where(eq(botManifests.id, input.manifestId));
        await audit(context.db, {
          workspaceId,
          actorId: context.actor.id,
          botId: input.botId,
          action:
            input.decision === 'approve' ? 'bots.manifest.approved' : 'bots.manifest.rejected',
          target: { manifestId: input.manifestId },
        });
        return findDetails(context, input.botId);
      }),
  },

  deliveries: {
    summary: authenticated
      .meta(
        openapi({
          method: 'GET',
          path: '/bots/{botId}/deliveries',
          summary: "See a bot's waiting and failed events",
        }),
      )
      .input(BotId)
      .output(
        z.object({
          pending: z.number().int(),
          leased: z.number().int(),
          failed: z.array(
            z.object({
              id: z.uuid(),
              type: z.string(),
              attempts: z.number().int(),
              failure: z.string().nullable(),
              createdAt: z.date(),
            }),
          ),
          oldestPendingAt: z.date().nullable(),
          connections: z.array(
            z.object({
              id: z.uuid(),
              inFlight: z.number().int(),
              maxInFlight: z.number().int(),
              observing: z.boolean(),
            }),
          ),
        }),
      )
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        const counts = await context.db
          .select({
            status: botDeliveries.status,
            total: sql<number>`count(*)::int`,
            oldest: sql<Date | null>`min(${botDeliveries.createdAt})`,
          })
          .from(botDeliveries)
          .where(eq(botDeliveries.botId, input.botId))
          .groupBy(botDeliveries.status);
        const failed = await context.db
          .select({
            id: botDeliveries.id,
            type: botDeliveries.type,
            attempts: botDeliveries.attempts,
            failure: botDeliveries.failure,
            createdAt: botDeliveries.createdAt,
          })
          .from(botDeliveries)
          .where(and(eq(botDeliveries.botId, input.botId), eq(botDeliveries.status, 'failed')))
          .orderBy(desc(botDeliveries.createdAt))
          .limit(100);
        const count = (status: string) => counts.find((row) => row.status === status)?.total ?? 0;
        const oldest = counts.find((row) => row.status === 'pending')?.oldest;
        return {
          pending: count('pending'),
          leased: count('leased'),
          failed,
          oldestPendingAt: oldest ? new Date(oldest) : null,
          connections: context.bots.connectionsOf(input.botId),
        };
      }),

    retry: authenticated
      .meta(
        openapi({
          method: 'POST',
          path: '/bots/{botId}/deliveries/{deliveryId}/retry',
          summary: 'Send a failed event again',
        }),
      )
      .input(BotId.extend({ deliveryId: z.uuid() }))
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        if (!(await queue.retry(context.db, input.botId, input.deliveryId)))
          throw new ORPCError('NOT_FOUND');
        await context.bots.sweep();
      }),

    discard: authenticated
      .meta(
        openapi({
          method: 'DELETE',
          path: '/bots/{botId}/deliveries/{deliveryId}',
          summary: 'Drop a waiting or failed event',
        }),
      )
      .input(BotId.extend({ deliveryId: z.uuid() }))
      .handler(async ({ input, context }) => {
        await requireManagedBot(context.db, input.botId, context.actor.id);
        if (!(await queue.discard(context.db, input.botId, input.deliveryId)))
          throw new ORPCError('NOT_FOUND');
      }),
  },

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
        const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
        const key = await createApiKey(context.db, input.botId, input.name);
        await audit(context.db, {
          workspaceId,
          actorId: context.actor.id,
          botId: input.botId,
          action: 'bots.keys.created',
          target: { keyId: key.id },
        });
        return key;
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
        const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
        if (!(await revokeApiKey(context.db, input.botId, input.keyId)))
          throw new ORPCError('NOT_FOUND');
        await context.bots.revoke(input.botId, input.keyId);
        await audit(context.db, {
          workspaceId,
          actorId: context.actor.id,
          botId: input.botId,
          action: 'bots.keys.revoked',
          target: { keyId: input.keyId },
        });
      }),
  },
};

async function workspaceOf(db: Database, botId: string) {
  const [bot] = await db
    .select({ workspaceId: table.workspaceId })
    .from(table)
    .where(eq(table.userId, botId));
  if (!bot) throw new ORPCError('NOT_FOUND');
  return bot.workspaceId;
}

async function requireManagedBot(db: Database, botId: string, userId: string) {
  const workspaceId = await workspaceOf(db, botId);
  await requireManager(db, workspaceId, userId);
  return workspaceId;
}
