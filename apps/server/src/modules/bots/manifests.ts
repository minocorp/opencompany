import { and, desc, eq, inArray, max, ne } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botManifests, bots as table, type JsonObject } from '@opencompany/db/schema';
import { audit } from '../../audit.ts';
import { authenticated, type Context } from '../../orpc/base.ts';
import { isManagerRole, requireMember } from '../workspaces/access.ts';
import { approvedManifestOf, requireManagedBot, workspaceOf } from './access.ts';
import { emptyManifest, Escalation, escalations, hashManifest, Manifest } from './manifest.ts';
import { asVersion, BotDetails, BotId, findDetails, ManifestVersion } from './model.ts';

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
  await context.bots
    .subscriptionsChanged(botId)
    .catch((error: unknown) =>
      context.logger.warn({ err: error, botId }, 'failed to apply new bot subscriptions'),
    );
}

export const manifests = {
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
      if (!isBot && !isManagerRole(await requireMember(context.db, workspaceId, context.actor.id)))
        throw new ORPCError('FORBIDDEN', { message: 'Only the bot or an admin can do this' });
      const current =
        (await approvedManifestOf(context.db, input.botId))?.manifest ?? emptyManifest;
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
      if (widened.length === 0 || !isBot) {
        await approve(
          context,
          workspaceId,
          input.botId,
          created!.id,
          isBot ? null : context.actor.id,
        );
        await audit(context.db, {
          workspaceId,
          actorId: context.actor.id,
          botId: input.botId,
          action: 'bots.manifest.approved',
          target: { manifestId: created!.id, automatic: isBot },
        });
      }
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
        action: input.decision === 'approve' ? 'bots.manifest.approved' : 'bots.manifest.rejected',
        target: { manifestId: input.manifestId },
      });
      return findDetails(context, input.botId);
    }),
};
