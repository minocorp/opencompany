import { timingSafeEqual } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { channels, messages, webhooks } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { hashToken } from '../../auth/token.ts';
import type { Services } from '../../services.ts';
import { syncMentions } from '../messages/mentions.ts';
import { notifyMessage } from '../messages/notify.ts';

type Webhook = NonNullable<Awaited<ReturnType<typeof findWebhook>>>;

const matches = (expected: string, actual: string) =>
  expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));

export async function findWebhook(db: Database, webhookId: string, token: string) {
  const [webhook] = await db
    .select({
      id: webhooks.id,
      tokenHash: webhooks.tokenHash,
      channelId: channels.id,
      workspaceId: channels.workspaceId,
      kind: channels.kind,
      archivedAt: channels.archivedAt,
    })
    .from(webhooks)
    .innerJoin(channels, eq(channels.id, webhooks.channelId))
    .where(and(eq(webhooks.id, webhookId), isNull(webhooks.deletedAt)));
  if (!webhook || !matches(webhook.tokenHash, hashToken(token))) return null;
  return webhook;
}

export async function receive(
  services: Pick<Services, 'events' | 'push' | 'announce' | 'inbox'>,
  webhook: Webhook,
  post: { text: string; name?: string | undefined; avatarUrl?: string | undefined },
) {
  const { text, name, avatarUrl } = post;
  const sender = { ...(name && { name }), ...(avatarUrl && { avatarUrl }) };
  const channel = { id: webhook.channelId, workspaceId: webhook.workspaceId, kind: webhook.kind };
  const messageId = await services.events.write(null, async (tx, emit) => {
    const [created] = await tx
      .insert(messages)
      .values({
        channelId: channel.id,
        webhookId: webhook.id,
        webhookSender: Object.keys(sender).length > 0 ? sender : null,
        body: text,
      })
      .returning({ id: messages.id });
    await syncMentions(tx, { id: created!.id, authorId: null, body: text }, channel);
    emit(
      channel.workspaceId,
      { type: 'message.created', data: { messageId: created!.id } },
      { channelId: channel.id },
    );
    return created!.id;
  });
  notifyMessage(services, messageId);
  return messageId;
}
