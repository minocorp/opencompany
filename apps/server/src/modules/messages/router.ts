import { and, asc, desc, eq, gt, isNull, lt } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { mentions, messages as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authed } from '../../orpc/base.ts';
import { isManager, requireActive, requireChannel, requireJoined } from '../channels/access.ts';
import { syncMentions } from './mentions.ts';
import { Message, messageColumns } from './model.ts';

const Body = z.string().trim().min(1).max(40_000);
const MessageId = z.object({ messageId: z.uuid() });
const Limit = z.coerce.number().int().min(1).max(100).default(50);

export const messages = {
  send: authed
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/messages',
        summary: 'Send a message',
      }),
    )
    .input(z.object({ channelId: z.uuid(), body: Body, threadId: z.uuid().optional() }))
    .output(Message)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      if (input.threadId) await requireThreadRoot(context.db, input.threadId, channel.id);

      return context.events.write(context.actor.id, async (tx, emit) => {
        const [created] = await tx
          .insert(table)
          .values({
            channelId: channel.id,
            threadId: input.threadId,
            authorId: context.actor.id,
            body: input.body,
          })
          .returning({ id: table.id });
        await syncMentions(
          tx,
          { id: created!.id, authorId: context.actor.id, body: input.body },
          channel,
        );
        emit(
          channel.workspaceId,
          { type: 'message.created', data: { messageId: created!.id } },
          channel.id,
        );
        return find(tx, created!.id);
      });
    }),

  list: authed
    .meta(
      openapi({
        method: 'GET',
        path: '/channels/{channelId}/messages',
        summary: 'List messages, newest first',
      }),
    )
    .input(z.object({ channelId: z.uuid(), before: z.uuid().optional(), limit: Limit }))
    .output(z.array(Message))
    .handler(async ({ input, context }) => {
      await requireChannel(context.db, input.channelId, context.actor.id);
      return context.db
        .select(messageColumns)
        .from(table)
        .where(
          and(
            eq(table.channelId, input.channelId),
            isNull(table.threadId),
            input.before ? lt(table.id, input.before) : undefined,
          ),
        )
        .orderBy(desc(table.id))
        .limit(input.limit);
    }),

  replies: authed
    .meta(
      openapi({
        method: 'GET',
        path: '/messages/{messageId}/replies',
        summary: 'List thread replies, oldest first',
      }),
    )
    .input(MessageId.extend({ after: z.uuid().optional(), limit: Limit }))
    .output(z.array(Message))
    .handler(async ({ input, context }) => {
      await requireMessage(context.db, input.messageId, context.actor.id);
      return context.db
        .select(messageColumns)
        .from(table)
        .where(
          and(
            eq(table.threadId, input.messageId),
            input.after ? gt(table.id, input.after) : undefined,
          ),
        )
        .orderBy(asc(table.id))
        .limit(input.limit);
    }),

  get: authed
    .meta(openapi({ method: 'GET', path: '/messages/{messageId}', summary: 'Get a message' }))
    .input(MessageId)
    .output(Message)
    .handler(async ({ input, context }) => {
      await requireMessage(context.db, input.messageId, context.actor.id);
      return find(context.db, input.messageId);
    }),

  edit: authed
    .meta(openapi({ method: 'PATCH', path: '/messages/{messageId}', summary: 'Edit your message' }))
    .input(MessageId.extend({ body: Body }))
    .output(Message)
    .handler(async ({ input, context }) => {
      const { message, channel } = await requireMessage(
        context.db,
        input.messageId,
        context.actor.id,
      );
      requireJoined(channel);
      if (message.authorId !== context.actor.id)
        throw new ORPCError('FORBIDDEN', { message: 'Only the author can edit' });
      if (message.deletedAt) throw new ORPCError('NOT_FOUND');

      return context.events.write(context.actor.id, async (tx, emit) => {
        await tx
          .update(table)
          .set({ body: input.body, editedAt: new Date() })
          .where(eq(table.id, message.id));
        await syncMentions(
          tx,
          { id: message.id, authorId: context.actor.id, body: input.body },
          channel,
        );
        emit(
          channel.workspaceId,
          { type: 'message.updated', data: { messageId: message.id } },
          channel.id,
        );
        return find(tx, message.id);
      });
    }),

  delete: authed
    .meta(openapi({ method: 'DELETE', path: '/messages/{messageId}', summary: 'Delete a message' }))
    .input(MessageId)
    .handler(async ({ input, context }) => {
      const { message, channel } = await requireMessage(
        context.db,
        input.messageId,
        context.actor.id,
      );
      requireActive(channel);
      if (message.authorId !== context.actor.id && !isManager(channel)) {
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the author or workspace admins can delete',
        });
      }
      if (message.deletedAt) return;

      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx
          .update(table)
          .set({ body: '', deletedAt: new Date() })
          .where(eq(table.id, message.id));
        await tx.delete(mentions).where(eq(mentions.messageId, message.id));
        emit(
          channel.workspaceId,
          { type: 'message.deleted', data: { messageId: message.id } },
          channel.id,
        );
      });
    }),
};

async function find(db: Database, messageId: string) {
  const [message] = await db.select(messageColumns).from(table).where(eq(table.id, messageId));
  if (!message) throw new ORPCError('NOT_FOUND');
  return message;
}

async function requireMessage(db: Database, messageId: string, userId: string) {
  const [message] = await db
    .select({
      id: table.id,
      channelId: table.channelId,
      authorId: table.authorId,
      deletedAt: table.deletedAt,
    })
    .from(table)
    .where(eq(table.id, messageId));
  if (!message) throw new ORPCError('NOT_FOUND');
  return { message, channel: await requireChannel(db, message.channelId, userId) };
}

async function requireThreadRoot(db: Database, threadId: string, channelId: string) {
  const [root] = await db
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        eq(table.id, threadId),
        eq(table.channelId, channelId),
        isNull(table.threadId),
        isNull(table.deletedAt),
      ),
    );
  if (!root) throw new ORPCError('NOT_FOUND', { message: 'Thread not found' });
}
