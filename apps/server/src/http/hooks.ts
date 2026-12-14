import { timingSafeEqual } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { channels, messages, webhooks } from '@opencompany/db/schema';
import { hashToken } from '../auth/token.ts';
import { syncMentions } from '../modules/messages/mentions.ts';
import type { Services } from '../services.ts';

const Params = z.object({ webhookId: z.uuid(), token: z.string().min(1).max(200) });

const Payload = z.object({
  text: z.string().trim().min(1).max(40_000),
  name: z.string().trim().min(1).max(80).optional(),
  avatarUrl: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .optional(),
});

const matches = (expected: string, actual: string) =>
  expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));

export function hooks(services: Services) {
  return new Hono().post('/:webhookId/:token', bodyLimit({ maxSize: 64 * 1024 }), async (c) => {
    const params = Params.safeParse(c.req.param());
    if (!params.success) return c.json({ error: 'Unknown webhook' }, 404);

    const [webhook] = await services.db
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
      .where(and(eq(webhooks.id, params.data.webhookId), isNull(webhooks.deletedAt)));
    if (!webhook || !matches(webhook.tokenHash, hashToken(params.data.token)))
      return c.json({ error: 'Unknown webhook' }, 404);
    if (webhook.archivedAt) return c.json({ error: 'The channel is archived' }, 410);

    const json: unknown = await c.req.json().catch(() => null);
    const payload = Payload.safeParse(json);
    if (!payload.success)
      return c.json(
        { error: 'Send JSON like {"text": "Hello"}', issues: payload.error.issues },
        400,
      );

    const { text, name, avatarUrl } = payload.data;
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
    void services.push.notifyMessage(messageId);
    void services.botEvents.message(messageId);
    void services.inbox.message(messageId);
    return c.json({ id: messageId }, 201);
  });
}
