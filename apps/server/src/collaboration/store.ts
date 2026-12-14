import { and, asc, desc, eq, gt, lte } from 'drizzle-orm';
import * as Y from 'yjs';
import { contentOf, plainText } from '@opencompany/editor';
import { documents, documentUpdates, documentVersions } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

const versionInterval = 10 * 60 * 1000;

function mergeStored(state: Uint8Array | null, updates: Uint8Array[]) {
  const parts = state ? [state, ...updates] : updates;
  return parts.length === 0 ? null : Y.mergeUpdates(parts);
}

export function documentFrom(state: Uint8Array | null) {
  const document = new Y.Doc();
  if (state) Y.applyUpdate(document, state);
  return document;
}

export async function loadState(db: Database, documentId: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ state: documents.state })
      .from(documents)
      .where(eq(documents.id, documentId));
    if (!row) return null;
    const updates = await updatesSince(tx, documentId, 0);
    return {
      state: mergeStored(
        row.state,
        updates.map(({ update }) => update),
      ),
      lastId: updates.at(-1)?.id ?? 0,
    };
  });
}

export function updatesSince(db: Database, documentId: string, after: number) {
  return db
    .select({ id: documentUpdates.id, update: documentUpdates.update })
    .from(documentUpdates)
    .where(and(eq(documentUpdates.documentId, documentId), gt(documentUpdates.id, after)))
    .orderBy(asc(documentUpdates.id));
}

export async function appendUpdate(
  db: Database,
  documentId: string,
  update: Uint8Array,
  userId: string | null,
) {
  const [row] = await db
    .insert(documentUpdates)
    .values({ documentId, update: Buffer.from(update), userId })
    .returning({ id: documentUpdates.id });
  return row!.id;
}

export async function compact(
  db: Database,
  documentId: string,
  { now = new Date(), newVersion = false }: { now?: Date; newVersion?: boolean } = {},
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ state: documents.state })
      .from(documents)
      .where(eq(documents.id, documentId))
      .for('update');
    if (!row) return false;
    const updates = await tx
      .select({
        id: documentUpdates.id,
        update: documentUpdates.update,
        userId: documentUpdates.userId,
      })
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, documentId))
      .orderBy(asc(documentUpdates.id));
    if (updates.length === 0) return false;

    const state = mergeStored(
      row.state,
      updates.map(({ update }) => update),
    )!;
    const editorIds = [...new Set(updates.flatMap(({ userId }) => (userId ? [userId] : [])))];
    await tx
      .update(documents)
      .set({
        state: Buffer.from(state),
        text: plainText(contentOf(documentFrom(state))),
        updatedAt: now,
        ...(editorIds.length > 0 && { editorId: editorIds.at(-1) }),
      })
      .where(eq(documents.id, documentId));
    await tx
      .delete(documentUpdates)
      .where(
        and(
          eq(documentUpdates.documentId, documentId),
          lte(documentUpdates.id, updates.at(-1)!.id),
        ),
      );

    const [latest] = await tx
      .select({ createdAt: documentVersions.createdAt, editorIds: documentVersions.editorIds })
      .from(documentVersions)
      .where(eq(documentVersions.documentId, documentId))
      .orderBy(desc(documentVersions.createdAt))
      .limit(1);
    if (newVersion || !latest || now.getTime() - latest.createdAt.getTime() >= versionInterval) {
      await tx
        .insert(documentVersions)
        .values({ documentId, state: Buffer.from(state), editorIds, createdAt: now });
    } else {
      await tx
        .update(documentVersions)
        .set({
          state: Buffer.from(state),
          editorIds: [...new Set([...latest.editorIds, ...editorIds])],
        })
        .where(
          and(
            eq(documentVersions.documentId, documentId),
            eq(documentVersions.createdAt, latest.createdAt),
          ),
        );
    }
    return true;
  });
}

export async function staleDocumentIds(db: Database, olderThan: Date, limit: number) {
  const rows = await db
    .selectDistinct({ documentId: documentUpdates.documentId })
    .from(documentUpdates)
    .where(lte(documentUpdates.createdAt, olderThan))
    .limit(limit);
  return rows.map(({ documentId }) => documentId);
}
