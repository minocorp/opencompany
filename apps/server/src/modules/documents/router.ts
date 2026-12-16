import { randomUUIDv7 } from 'node:crypto';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import * as Y from 'yjs';
import { z } from 'zod';
import {
  appendContent,
  contentOf,
  plainText,
  replaceContent,
  toMarkdown,
} from '@opencompany/editor';
import { channels, documents as table, documentVersions } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { documentFrom, loadState, syncDocumentMentions } from '../../collaboration/store.ts';
import { escapeLike } from '../../lib/text.ts';
import { authenticated } from '../../orpc/base.ts';
import type { Services } from '../../services.ts';
import { retireChannels } from '../channels/model.ts';
import { requireMember, requireOwnerOrManager } from '../workspaces/access.ts';
import {
  DocumentSummary,
  notifyDocumentMentions,
  positionFor,
  requireDocument,
  requireParent,
  subtreeOf,
  summaryColumns,
  parseMarkdown,
} from './model.ts';
import { byPosition } from '../../lib/ordering.ts';

const Title = z.string().trim().max(200);
const Icon = z.string().trim().min(1).max(16);
const Markdown = z.string().max(500_000);
const DocumentId = z.object({ documentId: z.uuid() });

const Document = DocumentSummary.extend({ markdown: z.string() });

const Version = z.object({ id: z.uuid(), createdAt: z.date(), editorIds: z.array(z.uuid()) });

type DocumentAccess = Awaited<ReturnType<typeof requireDocument>>;

function withoutRole(access: DocumentAccess) {
  const { role: _, ...document } = access;
  return document;
}

async function markdownOf(db: Database, documentId: string) {
  const loaded = await loadState(db, documentId);
  return toMarkdown(contentOf(documentFrom(loaded?.state ?? null)));
}

function contentChanged(
  context: Services & { actor: { id: string } },
  { id, workspaceId }: Pick<DocumentAccess, 'id' | 'workspaceId'>,
) {
  return context.events.write(context.actor.id, async (_tx, emit) =>
    emit(workspaceId, {
      type: 'document.updated',
      data: { documentId: id, fields: ['content'] },
    }),
  );
}

export const documents = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/documents',
        summary: 'List pages',
        description: 'Every page in the workspace, ordered for display within each parent.',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(DocumentSummary))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const rows = await context.db
        .select(summaryColumns)
        .from(table)
        .where(eq(table.workspaceId, input.workspaceId));
      return rows.toSorted(byPosition);
    }),

  get: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/documents/{documentId}',
        summary: 'Read a page',
        description: 'Includes the content as Markdown. Mentions appear as `<@userId>`.',
      }),
    )
    .input(DocumentId)
    .output(Document)
    .handler(async ({ input, context }) => {
      const document = withoutRole(
        await requireDocument(context.db, input.documentId, context.actor.id),
      );
      return { ...document, markdown: await markdownOf(context.db, document.id) };
    }),

  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/documents',
        summary: 'Create a page',
        description: 'Without `parentId` it is a top-level page. It goes last among its siblings.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        parentId: z.uuid().nullable().default(null),
        title: Title.default(''),
        icon: Icon.nullable().default(null),
        markdown: Markdown.optional(),
      }),
    )
    .output(DocumentSummary)
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      if (input.parentId) await requireParent(context.db, input.workspaceId, input.parentId);
      const content = input.markdown
        ? await parseMarkdown(context.db, input.workspaceId, input.markdown)
        : null;
      const initial = content ? new Y.Doc() : null;
      if (initial && content) replaceContent(initial, content);

      const { document, mentionedIds } = await context.events.write(
        context.actor.id,
        async (tx, emit) => {
          const id = randomUUIDv7();
          const [channel] = await tx
            .insert(channels)
            .values({
              workspaceId: input.workspaceId,
              kind: 'document',
              name: id,
              createdBy: context.actor.id,
            })
            .returning({ id: channels.id });
          const [document] = await tx
            .insert(table)
            .values({
              id,
              workspaceId: input.workspaceId,
              parentId: input.parentId,
              position: await positionFor(tx, input.workspaceId, input.parentId, undefined),
              title: input.title,
              icon: input.icon,
              channelId: channel!.id,
              creatorId: context.actor.id,
              editorId: context.actor.id,
              ...(initial &&
                content && {
                  state: Buffer.from(Y.encodeStateAsUpdate(initial)),
                  text: plainText(content),
                }),
            })
            .returning(summaryColumns);
          emit(input.workspaceId, { type: 'document.created', data: { documentId: id } });
          return {
            document: document!,
            mentionedIds: content ? await syncDocumentMentions(tx, id, content) : [],
          };
        },
      );
      if (mentionedIds.length > 0)
        notifyDocumentMentions(context, document.id, mentionedIds, context.actor.id);
      return document;
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/documents/{documentId}',
        summary: 'Rename, set the icon of, or move a page',
        description:
          'To move, send `parentId` (null for top level) and `afterId`: the sibling to follow, or null to go first. Leaving `afterId` out puts it last.',
      }),
    )
    .input(
      DocumentId.extend({
        title: Title.optional(),
        icon: Icon.nullable().optional(),
        parentId: z.uuid().nullable().optional(),
        afterId: z.uuid().nullable().optional(),
      }),
    )
    .output(DocumentSummary)
    .handler(async ({ input, context }) => {
      const current = await requireDocument(context.db, input.documentId, context.actor.id);
      const moving = input.parentId !== undefined || input.afterId !== undefined;
      const parentId = input.parentId === undefined ? current.parentId : input.parentId;
      if (moving && parentId)
        await requireParent(context.db, current.workspaceId, parentId, current.id);

      return context.events.write(context.actor.id, async (tx, emit) => {
        const values: Partial<typeof table.$inferInsert> = {};
        if (input.title !== undefined && input.title !== current.title) values.title = input.title;
        if (input.icon !== undefined && input.icon !== current.icon) values.icon = input.icon;
        if (moving) {
          const position = await positionFor(
            tx,
            current.workspaceId,
            parentId,
            input.afterId,
            current.id,
          );
          if (parentId !== current.parentId || position !== current.position)
            Object.assign(values, { parentId, position });
        }
        const fields = Object.keys(values);
        if (fields.length === 0) return withoutRole(current);
        const [document] = await tx
          .update(table)
          .set({ ...values, updatedAt: new Date(), editorId: context.actor.id })
          .where(eq(table.id, current.id))
          .returning(summaryColumns);
        emit(current.workspaceId, {
          type: 'document.updated',
          data: { documentId: current.id, fields },
        });
        return document!;
      });
    }),

  write: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/documents/{documentId}/content',
        summary: 'Write page content as Markdown',
        description:
          '`replace` swaps the whole body, `append` adds to the end. People editing the page see the change live.',
      }),
    )
    .input(DocumentId.extend({ markdown: Markdown, mode: z.enum(['replace', 'append']) }))
    .output(Document)
    .handler(async ({ input, context }) => {
      const document = withoutRole(
        await requireDocument(context.db, input.documentId, context.actor.id),
      );
      const content = await parseMarkdown(context.db, document.workspaceId, input.markdown);
      const replacing = input.mode === 'replace';
      await context.collaboration.edit(
        document.id,
        context.actor.id,
        (doc) => (replacing ? replaceContent(doc, content) : appendContent(doc, content)),
        { newVersion: replacing },
      );
      const [updated] = await context.db
        .select(summaryColumns)
        .from(table)
        .where(eq(table.id, document.id));
      await contentChanged(context, document);
      return { ...updated!, markdown: await markdownOf(context.db, document.id) };
    }),

  delete: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/documents/{documentId}',
        summary: 'Delete a page and its subpages',
        description: 'Only its creator or workspace admins can delete it.',
      }),
    )
    .input(DocumentId)
    .handler(async ({ input, context }) => {
      const document = await requireDocument(context.db, input.documentId, context.actor.id);
      requireOwnerOrManager(
        document.creatorId,
        context.actor.id,
        document.role,
        'Only the creator or workspace admins can delete',
      );
      await context.events.write(context.actor.id, async (tx, emit) => {
        const ids = await subtreeOf(tx, document.id);
        const channelIds = (
          await tx.select({ channelId: table.channelId }).from(table).where(inArray(table.id, ids))
        ).map(({ channelId }) => channelId);
        await tx.delete(table).where(eq(table.id, document.id));
        await retireChannels(tx, channelIds);
        emit(document.workspaceId, { type: 'document.deleted', data: { documentIds: ids } });
      });
    }),

  versions: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/documents/{documentId}/versions',
        summary: 'List earlier versions of a page',
        description: 'Edits are grouped into one version per ten minutes. Newest first.',
      }),
    )
    .input(DocumentId)
    .output(z.array(Version))
    .handler(async ({ input, context }) => {
      await requireDocument(context.db, input.documentId, context.actor.id);
      await context.collaboration.settle(input.documentId);
      return context.db
        .select({
          id: documentVersions.id,
          createdAt: documentVersions.createdAt,
          editorIds: documentVersions.editorIds,
        })
        .from(documentVersions)
        .where(eq(documentVersions.documentId, input.documentId))
        .orderBy(desc(documentVersions.createdAt))
        .limit(100);
    }),

  version: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/documents/{documentId}/versions/{versionId}',
        summary: 'Read an earlier version as Markdown',
      }),
    )
    .input(DocumentId.extend({ versionId: z.uuid() }))
    .output(Version.extend({ markdown: z.string() }))
    .handler(async ({ input, context }) => {
      await requireDocument(context.db, input.documentId, context.actor.id);
      const version = await findVersion(context.db, input.documentId, input.versionId);
      const { state, ...rest } = version;
      return { ...rest, markdown: toMarkdown(contentOf(documentFrom(state))) };
    }),

  restore: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/documents/{documentId}/versions/{versionId}/restore',
        summary: 'Restore an earlier version',
        description: 'The current content is kept as its own version, so a restore can be undone.',
      }),
    )
    .input(DocumentId.extend({ versionId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const document = await requireDocument(context.db, input.documentId, context.actor.id);
      const version = await findVersion(context.db, input.documentId, input.versionId);
      const content = contentOf(documentFrom(version.state));
      await context.collaboration.edit(
        document.id,
        context.actor.id,
        (doc) => replaceContent(doc, content),
        { newVersion: true },
      );
      await contentChanged(context, document);
    }),

  search: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/search/documents',
        summary: 'Search pages by title and content',
        description: 'Every word must appear in the title or body. Titles rank first.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        query: z.string().trim().min(1).max(200),
        limit: z.coerce.number().int().min(1).max(50).default(10),
      }),
    )
    .output(z.array(DocumentSummary.extend({ snippet: z.string() })))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const words = input.query.split(/\s+/);
      const patterns = words.map((word) => `%${escapeLike(word)}%`);
      const rows = await context.db
        .select({ ...summaryColumns, text: table.text })
        .from(table)
        .where(
          and(
            eq(table.workspaceId, input.workspaceId),
            ...patterns.map((pattern) =>
              or(ilike(table.title, pattern), ilike(table.text, pattern)),
            ),
          ),
        )
        .orderBy(
          sql`case when ${table.title} ilike ${patterns[0]} then 0 else 1 end`,
          desc(table.updatedAt),
        )
        .limit(input.limit);
      return rows.map(({ text, ...document }) => ({
        ...document,
        snippet: snippetOf(text, words[0]!),
      }));
    }),
};

async function findVersion(db: Database, documentId: string, versionId: string) {
  const [version] = await db
    .select({
      id: documentVersions.id,
      createdAt: documentVersions.createdAt,
      editorIds: documentVersions.editorIds,
      state: documentVersions.state,
    })
    .from(documentVersions)
    .where(and(eq(documentVersions.id, versionId), eq(documentVersions.documentId, documentId)));
  if (!version) throw new ORPCError('NOT_FOUND');
  return version;
}

function snippetOf(text: string, word: string) {
  const flat = text.replaceAll(/\s+/g, ' ');
  const index = flat.toLowerCase().indexOf(word.toLowerCase());
  const start = Math.max(0, index - 60);
  const snippet = flat.slice(start, start + 180);
  return `${start > 0 ? '…' : ''}${snippet}${start + 180 < flat.length ? '…' : ''}`;
}
