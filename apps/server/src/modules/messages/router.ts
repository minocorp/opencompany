import { and, asc, desc, eq, gt, inArray, isNull, lt } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { channelMembers, files, mentions, messages as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { isManager, requireActive, requireChannel, requireJoined } from '../channels/access.ts';
import { advanceRead } from '../channels/read-state.ts';
import { requireOwnInvocation } from '../ephemerals/router.ts';
import { syncMentions } from './mentions.ts';
import { findMessage, requireMessage, requireThreadRoot } from './access.ts';
import { inChannel, Message, messageColumns } from './model.ts';

const Body = z.string().trim().max(40_000);
const FileIds = z
  .array(z.uuid())
  .max(10)
  .transform((ids) => [...new Set(ids)]);
const MessageId = z.object({ messageId: z.uuid() });
const Limit = z.coerce.number().int().min(1).max(100).default(50);
const clockSkew = 5 * 60 * 1000;

export const messages = {
  send: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/channels/{channelId}/messages',
        summary: 'Send a message',
      }),
    )
    .input(
      z
        .object({
          id: z.uuidv7().optional(),
          channelId: z.uuid(),
          body: Body.default(''),
          fileIds: FileIds.default([]),
          threadId: z.uuid().optional(),
          alsoInChannel: z.boolean().default(false),
          invocationId: z.uuid().optional(),
        })
        .refine(
          (input) => input.body || input.fileIds.length > 0,
          'Write a message or attach a file',
        )
        .refine(
          (input) => !input.alsoInChannel || input.threadId,
          'Only thread replies can also go to the channel',
        ),
    )
    .output(Message)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      if (input.threadId) await requireThreadRoot(context.db, input.threadId, channel.id);
      if (input.invocationId)
        await requireOwnInvocation(context.db, input.invocationId, context.actor.id, channel.id);

      const sent = { ...input, authorId: context.actor.id, threadId: input.threadId ?? null };
      if (input.id) {
        const existing = await findSent(context.db, input.id, sent);
        if (existing) return existing;
        if (Math.abs(timestampOf(input.id) - Date.now()) > clockSkew)
          throw new ORPCError('BAD_REQUEST', {
            message: 'Message id is too far from the current time',
          });
      }

      const { message, fresh } = await context.events.write(context.actor.id, async (tx, emit) => {
        const [created] = await tx
          .insert(table)
          .values({
            id: input.id,
            channelId: channel.id,
            threadId: input.threadId,
            alsoInChannel: input.alsoInChannel,
            authorId: context.actor.id,
            invocationId: input.invocationId,
            body: input.body,
          })
          .onConflictDoNothing({ target: table.id })
          .returning({ id: table.id });
        if (!created) {
          const existing = await findSent(tx, input.id!, sent);
          if (!existing) throw new ORPCError('CONFLICT', { message: 'Message id is taken' });
          return { message: existing, fresh: false };
        }
        await attach(tx, input.fileIds, {
          messageId: created.id,
          uploaderId: context.actor.id,
          workspaceId: channel.workspaceId,
        });
        if (!input.threadId || input.alsoInChannel)
          await advanceRead(tx, channel.id, context.actor.id, created.id);
        if (channel.kind === 'direct')
          await tx
            .update(channelMembers)
            .set({ hidden: false })
            .where(and(eq(channelMembers.channelId, channel.id), eq(channelMembers.hidden, true)));
        await syncMentions(
          tx,
          { id: created.id, authorId: context.actor.id, body: input.body },
          channel,
        );
        emit(
          channel.workspaceId,
          { type: 'message.created', data: { messageId: created.id } },
          { channelId: channel.id },
        );
        return { message: await findMessage(tx, created.id), fresh: true };
      });
      if (fresh) {
        void context.push.notifyMessage(message.id);
        void context.botEvents.message(message.id);
        void context.inbox.message(message.id);
      }
      return message;
    }),

  list: authenticated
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
            inChannel,
            input.before ? lt(table.id, input.before) : undefined,
          ),
        )
        .orderBy(desc(table.id))
        .limit(input.limit);
    }),

  replies: authenticated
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

  get: authenticated
    .meta(openapi({ method: 'GET', path: '/messages/{messageId}', summary: 'Get a message' }))
    .input(MessageId)
    .output(Message)
    .handler(async ({ input, context }) => {
      await requireMessage(context.db, input.messageId, context.actor.id);
      return findMessage(context.db, input.messageId);
    }),

  edit: authenticated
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
      if (!input.body && !(await hasAttachments(context.db, message.id)))
        throw new ORPCError('BAD_REQUEST', { message: 'Write a message' });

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
          { channelId: channel.id },
        );
        return findMessage(tx, message.id);
      });
    }),

  delete: authenticated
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
          { channelId: channel.id },
        );
      });
    }),
};

async function findSent(
  db: Database,
  id: string,
  sent: { channelId: string; threadId: string | null; authorId: string },
) {
  const [existing] = await db
    .select({ channelId: table.channelId, threadId: table.threadId, authorId: table.authorId })
    .from(table)
    .where(eq(table.id, id));
  if (!existing) return undefined;
  if (
    existing.channelId !== sent.channelId ||
    existing.threadId !== sent.threadId ||
    existing.authorId !== sent.authorId
  )
    throw new ORPCError('CONFLICT', { message: 'Message id is taken' });
  return findMessage(db, id);
}

function timestampOf(id: string) {
  return Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16);
}

async function attach(
  tx: Database,
  fileIds: string[],
  owner: { messageId: string; uploaderId: string; workspaceId: string },
) {
  if (fileIds.length === 0) return;
  const attached = await tx
    .update(files)
    .set({ messageId: owner.messageId })
    .where(
      and(
        inArray(files.id, fileIds),
        eq(files.uploaderId, owner.uploaderId),
        eq(files.workspaceId, owner.workspaceId),
        isNull(files.messageId),
      ),
    )
    .returning({ id: files.id });
  if (attached.length !== fileIds.length)
    throw new ORPCError('BAD_REQUEST', { message: 'Attach files you uploaded to this workspace' });
}

async function hasAttachments(db: Database, messageId: string) {
  const [file] = await db
    .select({ id: files.id })
    .from(files)
    .where(eq(files.messageId, messageId))
    .limit(1);
  return file !== undefined;
}
