import { and, desc, eq, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botManifests, bots as table, users } from '@opencompany/db/schema';
import type { Context } from '../../orpc/base.ts';
import { emptyManifest, Escalation, escalations, Manifest } from './manifest.ts';

export const BotId = z.object({ botId: z.uuid() });

export const Bot = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  description: z.string(),
  avatarId: z.uuid().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.date(),
});

export const ManifestVersion = z.object({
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

export const Limits = z.object({
  apiCallsPerDay: Limit,
  concurrentRuns: Limit,
  voiceMinutesPerDay: Limit,
});

export const BotDetails = Bot.extend({
  webhookUrl: z.string().nullable(),
  webhookSecret: z.string().nullable(),
  manifest: ManifestVersion.nullable(),
  pending: ManifestVersion.nullable(),
  pendingEscalations: z.array(Escalation),
  online: z.boolean(),
  limits: Limits,
});

export const asVersion = (row: typeof botManifests.$inferSelect | undefined) =>
  row ? ManifestVersion.parse(row) : null;

export async function findDetails(
  context: Context,
  botId: string,
): Promise<z.infer<typeof BotDetails>> {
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
