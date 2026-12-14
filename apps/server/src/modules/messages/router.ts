import { and, asc, desc, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { Ui } from '@opencompany/protocol/catalog';
import { applyPatches, Patch, PatchError } from '@opencompany/protocol/patch';
import { channelMembers, files, mentions, messages as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { isManager, requireActive, requireChannel, requireJoined } from '../channels/access.ts';
import { advanceRead } from '../channels/read-state.ts';
import { touchRuns } from '../../bots/runs.ts';
import { requireCanPostDirect } from '../bots/direct.ts';
import { checkApp } from '../bots/apps.ts';
import { checkUi, requireOwnCall, requireOwnRun } from './bot-content.ts';
import { syncMentions } from './mentions.ts';
import { findMessage, requireMessage, requireThreadRoot } from './access.ts';
import { App, inChannel, Message, messageColumns } from './model.ts';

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
          ui: Ui.optional(),
          app: App.extend({
            toolInput: App.shape.toolInput.default(null),
            toolResult: App.shape.toolResult.default(null),
          }).optional(),
          runId: z.uuid().optional(),
          callId: z.uuid().optional(),
          streaming: z.boolean().default(false),
        })
        .refine(
          (input) => input.body || input.fileIds.length > 0 || input.streaming,
          'Write a message or attach a file',
        )
        .refine((input) => (!input.ui && !input.app) || input.body || input.streaming, {
          message:
            'Write text too: people see it in notifications, search and anywhere ui cannot show',
          path: ['body'],
        })
        .refine(
          (input) => !input.alsoInChannel || input.threadId,
          'Only thread replies can also go to the channel',
        ),
    )
    .output(Message)
    .handler(async ({ input, context }) => {
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      await requireCanPostDirect(context.db, context.actor, channel);
      if (input.threadId) await requireThreadRoot(context.db, input.threadId, channel.id);
      const ui = input.ui ? await checkUi(context.db, context.actor, input.ui) : null;
      const app = input.app ? await checkApp(context.db, context.actor, input.app) : null;
      if (input.runId) await requireOwnRun(context.db, context.actor, input.runId);
      if (input.callId) await requireOwnCall(context.db, context.actor, input.callId, channel.id);
      if (input.streaming && context.actor.kind !== 'bot')
        throw new ORPCError('FORBIDDEN', { message: 'Only bots stream messages' });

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
            callId: input.callId,
            runId: input.runId,
            body: input.body,
            ui,
            app,
            streaming: input.streaming,
            streamedAt: input.streaming ? new Date() : null,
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
      if (input.runId) await touchRuns(context.db, [input.runId]);
      if (fresh && !input.streaming) notifyAbout(context, message.id);
      return message;
    }),

  append: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/messages/{messageId}/append',
        summary: 'Add text to a message you are streaming',
        description:
          'offset is the length of the text you have sent so far. Sending the same chunk again is harmless; a gap or overlap returns CONFLICT with the length the server has.',
      }),
    )
    .input(MessageId.extend({ offset: z.number().int().min(0), text: z.string().min(1).max(8000) }))
    .output(z.object({ length: z.number().int() }))
    .handler(async ({ input, context }) => {
      const stream = await requireOwnStream(context, input.messageId);
      const length = stream.body.length;
      const end = input.offset + input.text.length;
      if (
        input.offset < length &&
        end <= length &&
        stream.body.slice(input.offset, end) === input.text
      )
        return { length };
      if (input.offset !== length)
        throw new ORPCError('CONFLICT', { message: 'The offset does not match', data: { length } });
      if (end > 40_000)
        throw new ORPCError('BAD_REQUEST', { message: 'Messages hold up to 40,000 characters' });
      const [updated] = await context.db
        .update(table)
        .set({ body: sql`${table.body} || ${input.text}`, streamedAt: new Date() })
        .where(
          and(
            eq(table.id, stream.id),
            eq(table.streaming, true),
            sql`length(${table.body}) = ${length}`,
          ),
        )
        .returning({ length: sql<number>`length(${table.body})`.mapWith(Number) });
      if (!updated)
        throw new ORPCError('CONFLICT', { message: 'The offset does not match', data: { length } });
      if (stream.runId) await touchRuns(context.db, [stream.runId]);
      await context.live.stream(stream.workspaceId, stream.id);
      return updated;
    }),

  patchUi: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/messages/{messageId}/ui/patches',
        summary: "Change a message's ui with JSON Patch",
        description:
          'revision is how many patch batches you have applied so far, starting at 0. Works while streaming and after.',
      }),
    )
    .input(
      MessageId.extend({
        revision: z.number().int().min(0),
        patches: z.array(Patch).min(1).max(100),
      }),
    )
    .output(z.object({ revision: z.number().int() }))
    .handler(async ({ input, context }) => {
      const owned = await requireOwnMessage(context, input.messageId);
      if (input.revision < owned.uiRevision) return { revision: owned.uiRevision };
      if (input.revision > owned.uiRevision)
        throw new ORPCError('CONFLICT', {
          message: 'The revision does not match',
          data: { revision: owned.uiRevision },
        });
      let patched: unknown;
      try {
        patched = applyPatches(
          (owned.ui ?? {
            catalog: 'opencompany/1',
            spec: { root: 'root', elements: {} },
          }) as z.core.util.JSONType,
          input.patches,
        );
      } catch (error) {
        if (error instanceof PatchError)
          throw new ORPCError('BAD_REQUEST', { message: error.message });
        throw error;
      }
      const parsed = Ui.safeParse(patched);
      if (!parsed.success)
        throw new ORPCError('BAD_REQUEST', { message: z.prettifyError(parsed.error) });
      const ui = await checkUi(context.db, context.actor, parsed.data);
      const [updated] = await context.db
        .update(table)
        .set({
          ui,
          uiRevision: owned.uiRevision + 1,
          streamedAt: owned.streaming ? new Date() : null,
        })
        .where(and(eq(table.id, owned.id), eq(table.uiRevision, owned.uiRevision)))
        .returning({ revision: table.uiRevision });
      if (!updated) throw new ORPCError('CONFLICT', { message: 'The revision does not match' });
      if (owned.streaming) await context.live.stream(owned.workspaceId, owned.id);
      else await announceUpdate(context, owned, [{ field: 'ui', from: owned.ui, to: ui }]);
      return updated;
    }),

  finish: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/messages/{messageId}/finish',
        summary: 'Finish a message you were streaming',
        description:
          'Notifications and mentions go out now. Pass body or ui to replace what was streamed.',
      }),
    )
    .input(MessageId.extend({ body: Body.optional(), ui: Ui.nullable().optional() }))
    .output(Message)
    .handler(async ({ input, context }) => {
      const stream = await requireOwnStream(context, input.messageId);
      const body = input.body ?? stream.body;
      const ui =
        input.ui === undefined
          ? undefined
          : input.ui && (await checkUi(context.db, context.actor, input.ui));
      if (!body && !(await hasAttachments(context.db, stream.id)))
        throw new ORPCError('BAD_REQUEST', { message: 'Write a message' });
      const channel = await requireChannel(context.db, stream.channelId, context.actor.id);
      const message = await context.events.write(context.actor.id, async (tx, emit) => {
        const [finished] = await tx
          .update(table)
          .set({ body, ...(ui !== undefined && { ui }), streaming: false, streamedAt: null })
          .where(and(eq(table.id, stream.id), eq(table.streaming, true)))
          .returning({ id: table.id });
        if (!finished)
          throw new ORPCError('CONFLICT', { message: 'This message is already finished' });
        await syncMentions(tx, { id: stream.id, authorId: context.actor.id, body }, channel);
        emit(
          channel.workspaceId,
          { type: 'message.updated', data: { messageId: stream.id } },
          { channelId: channel.id },
        );
        return findMessage(tx, stream.id);
      });
      await context.live.stream(channel.workspaceId, stream.id);
      notifyAbout(context, message.id);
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
    .input(MessageId.extend({ body: Body, ui: Ui.nullable().optional() }))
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
      const ui =
        input.ui === undefined
          ? undefined
          : input.ui && (await checkUi(context.db, context.actor, input.ui));

      return context.events.write(context.actor.id, async (tx, emit) => {
        const previous = await findMessage(tx, message.id);
        await tx
          .update(table)
          .set({ body: input.body, ...(ui !== undefined && { ui }), editedAt: new Date() })
          .where(eq(table.id, message.id));
        await syncMentions(
          tx,
          { id: message.id, authorId: context.actor.id, body: input.body },
          channel,
        );
        emit(
          channel.workspaceId,
          {
            type: 'message.updated',
            data: {
              messageId: message.id,
              changes: [{ field: 'body', from: previous.body, to: input.body }],
            },
          },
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

type Context = Parameters<Parameters<typeof authenticated.handler>[0]>[0]['context'];

function notifyAbout(context: Context, messageId: string) {
  void context.push.notifyMessage(messageId);
  void context.announce.message(messageId);
  void context.inbox.message(messageId);
}

async function requireOwnMessage(context: Context, messageId: string) {
  const [owned] = await context.db
    .select({
      id: table.id,
      channelId: table.channelId,
      body: table.body,
      ui: table.ui,
      uiRevision: table.uiRevision,
      streaming: table.streaming,
      runId: table.runId,
      authorId: table.authorId,
      deletedAt: table.deletedAt,
    })
    .from(table)
    .where(eq(table.id, messageId));
  if (!owned || owned.deletedAt || owned.authorId !== context.actor.id)
    throw new ORPCError('NOT_FOUND');
  const channel = await requireChannel(context.db, owned.channelId, context.actor.id);
  return { ...owned, workspaceId: channel.workspaceId };
}

async function requireOwnStream(context: Context, messageId: string) {
  const owned = await requireOwnMessage(context, messageId);
  if (!owned.streaming)
    throw new ORPCError('CONFLICT', { message: 'This message is already finished' });
  return owned;
}

async function announceUpdate(
  context: Context,
  message: { id: string; channelId: string; workspaceId: string },
  changes: { field: string; from: z.core.util.JSONType; to: z.core.util.JSONType }[],
) {
  await context.events.write(context.actor.id, async (_tx, emit) =>
    emit(
      message.workspaceId,
      { type: 'message.updated', data: { messageId: message.id, changes } },
      { channelId: message.channelId },
    ),
  );
}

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
