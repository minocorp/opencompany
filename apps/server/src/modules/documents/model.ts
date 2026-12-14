import { and, eq, inArray, isNull } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { generateKeyBetween } from 'fractional-indexing';
import { z } from 'zod';
import { labelMentions, mentionedIds, type JSONContent } from '@opencompany/editor';
import { documents, members, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

export const DocumentSummary = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  parentId: z.uuid().nullable(),
  position: z.string(),
  title: z.string(),
  icon: z.string().nullable(),
  channelId: z.uuid(),
  creatorId: z.uuid().nullable(),
  editorId: z.uuid().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const summaryColumns = {
  id: documents.id,
  workspaceId: documents.workspaceId,
  parentId: documents.parentId,
  position: documents.position,
  title: documents.title,
  icon: documents.icon,
  channelId: documents.channelId,
  creatorId: documents.creatorId,
  editorId: documents.editorId,
  createdAt: documents.createdAt,
  updatedAt: documents.updatedAt,
};

export const byPosition = (a: { position: string }, b: { position: string }) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0;

export async function requireDocument(db: Database, documentId: string, userId: string) {
  const [document] = await db
    .select({ ...summaryColumns, role: members.role })
    .from(documents)
    .innerJoin(
      members,
      and(eq(members.workspaceId, documents.workspaceId), eq(members.userId, userId)),
    )
    .where(eq(documents.id, documentId));
  if (!document) throw new ORPCError('NOT_FOUND');
  return document;
}

async function siblingsOf(db: Database, workspaceId: string, parentId: string | null) {
  const rows = await db
    .select({ id: documents.id, position: documents.position })
    .from(documents)
    .where(
      and(
        eq(documents.workspaceId, workspaceId),
        parentId ? eq(documents.parentId, parentId) : isNull(documents.parentId),
      ),
    );
  return rows.toSorted(byPosition);
}

export async function positionFor(
  db: Database,
  workspaceId: string,
  parentId: string | null,
  afterId: string | null | undefined,
  movingId?: string,
) {
  const siblings = (await siblingsOf(db, workspaceId, parentId)).filter(
    ({ id }) => id !== movingId,
  );
  if (afterId === undefined) return generateKeyBetween(siblings.at(-1)?.position ?? null, null);
  if (afterId === null) return generateKeyBetween(null, siblings[0]?.position ?? null);
  const index = siblings.findIndex(({ id }) => id === afterId);
  if (index === -1) throw new ORPCError('BAD_REQUEST', { message: 'Place it next to a sibling' });
  return generateKeyBetween(siblings[index]!.position, siblings[index + 1]?.position ?? null);
}

export async function requireParent(
  db: Database,
  workspaceId: string,
  parentId: string,
  movingId?: string,
) {
  for (let ancestor: string | null = parentId; ancestor;) {
    if (ancestor === movingId)
      throw new ORPCError('BAD_REQUEST', { message: 'A page cannot move inside itself' });
    const [row] = await db
      .select({ parentId: documents.parentId, workspaceId: documents.workspaceId })
      .from(documents)
      .where(eq(documents.id, ancestor));
    if (!row || row.workspaceId !== workspaceId)
      throw new ORPCError('BAD_REQUEST', { message: 'Pick a parent page in this workspace' });
    ancestor = row.parentId;
  }
}

export async function subtreeOf(db: Database, documentId: string) {
  const ids = [documentId];
  for (let frontier = [documentId]; frontier.length > 0;) {
    const children = await db
      .select({ id: documents.id })
      .from(documents)
      .where(inArray(documents.parentId, frontier));
    frontier = children.map(({ id }) => id);
    ids.push(...frontier);
  }
  return ids;
}

export async function withMentionLabels(db: Database, content: JSONContent) {
  const ids = mentionedIds(content);
  if (ids.length === 0) return content;
  const rows = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, ids));
  const names = new Map(rows.map(({ id, name }) => [id, name]));
  return labelMentions(content, (id) => names.get(id));
}
