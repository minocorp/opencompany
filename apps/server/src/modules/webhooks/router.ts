import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { webhooks as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { generateToken, hashToken } from '../../auth/token.ts';
import { name } from '../../lib/text.ts';
import { authenticated } from '../../orpc/base.ts';
import type { Services } from '../../services.ts';
import { isAttached, requireActive, requireChannel } from '../channels/access.ts';
import { discardImage, storeImage } from '../users/avatar.ts';
import { requireOwnerOrManager } from '../workspaces/access.ts';

const Webhook = z.object({
  id: z.uuid(),
  channelId: z.uuid(),
  name: z.string(),
  avatarId: z.uuid().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.date(),
});

const WithUrl = z.object({ webhook: Webhook, url: z.string() });

const Name = name(80);

const WebhookId = z.object({ webhookId: z.uuid() });

const columns = {
  id: table.id,
  channelId: table.channelId,
  name: table.name,
  avatarId: sql<string | null>`${table.avatar}->>'id'`,
  createdBy: table.createdBy,
  createdAt: table.createdAt,
};

async function requireManagedChannel(db: Database, channelId: string, userId: string) {
  const channel = await requireChannel(db, channelId, userId);
  if (isAttached(channel.kind) || channel.kind === 'direct')
    throw new ORPCError('BAD_REQUEST', { message: 'Webhooks post to channels' });
  requireActive(channel);
  requireOwnerOrManager(
    channel.createdBy,
    userId,
    channel.role,
    'Only the channel creator or workspace admins can manage webhooks',
  );
  return channel;
}

async function requireWebhook(db: Database, webhookId: string, userId: string) {
  const [webhook] = await db
    .select({ ...columns, avatar: table.avatar })
    .from(table)
    .where(and(eq(table.id, webhookId), isNull(table.deletedAt)));
  if (!webhook) throw new ORPCError('NOT_FOUND');
  await requireManagedChannel(db, webhook.channelId, userId);
  return webhook;
}

async function findWebhook(db: Database, webhookId: string) {
  const [webhook] = await db.select(columns).from(table).where(eq(table.id, webhookId));
  return webhook!;
}

const urlOf = (services: Services, webhookId: string, token: string) =>
  `${services.publicUrl}/hooks/${webhookId}/${token}`;

export const webhooks = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/channels/{channelId}/webhooks',
        summary: "List a channel's webhooks",
      }),
    )
    .input(z.object({ channelId: z.uuid() }))
    .output(z.array(Webhook))
    .handler(async ({ input, context }) => {
      await requireManagedChannel(context.db, input.channelId, context.actor.id);
      return context.db
        .select(columns)
        .from(table)
        .where(and(eq(table.channelId, input.channelId), isNull(table.deletedAt)))
        .orderBy(asc(table.createdAt));
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/webhooks',
        summary: 'Create a webhook',
        description:
          'POST {"text": "..."} to the returned url to post in the channel. The url is shown only now.',
      }),
    )
    .input(z.object({ channelId: z.uuid(), name: Name }))
    .output(WithUrl)
    .handler(async ({ input, context }) => {
      await requireManagedChannel(context.db, input.channelId, context.actor.id);
      const token = generateToken();
      const [created] = await context.db
        .insert(table)
        .values({
          channelId: input.channelId,
          name: input.name,
          tokenHash: hashToken(token),
          createdBy: context.actor.id,
        })
        .returning({ id: table.id });
      return {
        webhook: await findWebhook(context.db, created!.id),
        url: urlOf(context, created!.id, token),
      };
    }),

  update: authenticated
    .meta(openapi({ method: 'PATCH', path: '/webhooks/{webhookId}', summary: 'Rename a webhook' }))
    .input(WebhookId.extend({ name: Name }))
    .output(Webhook)
    .handler(async ({ input, context }) => {
      await requireWebhook(context.db, input.webhookId, context.actor.id);
      await context.db.update(table).set({ name: input.name }).where(eq(table.id, input.webhookId));
      return findWebhook(context.db, input.webhookId);
    }),

  setAvatar: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/webhooks/{webhookId}/avatar',
        summary: "Set a webhook's avatar",
        description: 'A PNG, JPEG, WebP or GIF image up to 2 MB, sent as multipart form data.',
      }),
    )
    .input(WebhookId.extend({ file: z.file() }))
    .output(Webhook)
    .handler(async ({ input, context }) => {
      const current = await requireWebhook(context.db, input.webhookId, context.actor.id);
      const avatar = await storeImage(context, input.file);
      await context.db.update(table).set({ avatar }).where(eq(table.id, input.webhookId));
      await discardImage(context, current.avatar);
      return findWebhook(context.db, input.webhookId);
    }),

  removeAvatar: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/webhooks/{webhookId}/avatar',
        summary: "Remove a webhook's avatar",
      }),
    )
    .input(WebhookId)
    .output(Webhook)
    .handler(async ({ input, context }) => {
      const current = await requireWebhook(context.db, input.webhookId, context.actor.id);
      await context.db.update(table).set({ avatar: null }).where(eq(table.id, input.webhookId));
      await discardImage(context, current.avatar);
      return findWebhook(context.db, input.webhookId);
    }),

  regenerate: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/webhooks/{webhookId}/url',
        summary: "Replace a webhook's url",
        description: 'The old url stops working right away.',
      }),
    )
    .input(WebhookId)
    .output(WithUrl)
    .handler(async ({ input, context }) => {
      await requireWebhook(context.db, input.webhookId, context.actor.id);
      const token = generateToken();
      await context.db
        .update(table)
        .set({ tokenHash: hashToken(token) })
        .where(eq(table.id, input.webhookId));
      return {
        webhook: await findWebhook(context.db, input.webhookId),
        url: urlOf(context, input.webhookId, token),
      };
    }),

  delete: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/webhooks/{webhookId}',
        summary: 'Delete a webhook',
        description: 'Messages it posted stay.',
      }),
    )
    .input(WebhookId)
    .handler(async ({ input, context }) => {
      await requireWebhook(context.db, input.webhookId, context.actor.id);
      await context.db
        .update(table)
        .set({ deletedAt: new Date(), tokenHash: '' })
        .where(eq(table.id, input.webhookId));
    }),
};
