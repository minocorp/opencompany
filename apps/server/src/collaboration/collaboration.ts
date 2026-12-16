import { randomUUID } from 'node:crypto';
import { Hocuspocus, type Document, type Extension } from '@hocuspocus/server';
import { and, eq } from 'drizzle-orm';
import { applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { z } from 'zod';
import { documents, members } from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import { identify } from '../auth/actor.ts';
import type { Revocations } from '../auth/revocations.ts';
import type { Logger } from '../lib/logger.ts';
import {
  appendUpdate,
  compact as compactStored,
  loadState,
  staleDocumentIds,
  updatesSince,
} from './store.ts';

const channelName = 'opencompany_documents';
const flushDelay = 25;
const sweepInterval = 5 * 60 * 1000;
const staleAfter = 2 * 60 * 1000;
const maxAwarenessBytes = 6000;

const Notice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('update'), documentId: z.uuid(), instanceId: z.string() }),
  z.object({
    kind: z.literal('awareness'),
    documentId: z.uuid(),
    instanceId: z.string(),
    update: z.base64(),
  }),
]);

type Notice = z.infer<typeof Notice>;

export type EditorContext = { userId: string; sessionId?: string | null; workspaceId?: string };

type Pending = { updates: Uint8Array[]; userId: string | null; timer: NodeJS.Timeout };

const remote = { source: 'local', skipStoreHooks: true, context: { remote: true } } as const;

export type Collaboration = ReturnType<typeof createCollaboration>;

export type MentionListener = (
  documentId: string,
  userIds: string[],
  editorId: string | null,
) => void;

export function createCollaboration(
  db: Database,
  channel: Channel,
  logger: Logger,
  revocations: Revocations,
  onMentioned: MentionListener = () => {},
) {
  const instanceId = randomUUID();

  async function compact(documentId: string, options?: { newVersion?: boolean }) {
    const compacted = await compactStored(db, documentId, options);
    if (compacted && compacted.mentionedIds.length > 0)
      onMentioned(documentId, compacted.mentionedIds, compacted.editorId);
  }
  const lastSeen = new Map<string, number>();
  const pending = new Map<string, Pending>();
  const flushing = new Map<string, Promise<void>>();
  const sealing = new Set<string>();
  let unlisten: (() => Promise<void>) | undefined;
  let sweepTimer: NodeJS.Timeout | undefined;

  const announce = (notice: Notice) =>
    channel.notify(channelName, JSON.stringify(notice)).catch((error: unknown) => {
      logger.warn({ err: error }, 'failed to signal document change');
    });

  function flush(documentId: string): Promise<void> {
    const batch = pending.get(documentId);
    const previous = flushing.get(documentId) ?? Promise.resolve();
    if (!batch) return previous;
    clearTimeout(batch.timer);
    pending.delete(documentId);
    const next = previous
      .then(async () => {
        await appendUpdate(db, documentId, Y.mergeUpdates(batch.updates), batch.userId);
        await announce({ kind: 'update', documentId, instanceId });
      })
      .catch((error: unknown) => logger.error({ err: error, documentId }, 'failed to save edit'));
    flushing.set(documentId, next);
    return next;
  }

  function queue(documentId: string, update: Uint8Array, userId: string | null) {
    const batch = pending.get(documentId);
    if (batch && batch.userId === userId) {
      batch.updates.push(update);
      return;
    }
    if (batch) void flush(documentId);
    pending.set(documentId, {
      updates: [update],
      userId,
      timer: setTimeout(() => void flush(documentId), flushDelay),
    });
  }

  async function catchUp(document: Document, documentId: string) {
    const after = lastSeen.get(documentId);
    if (after === undefined) return;
    const updates = await updatesSince(db, documentId, after);
    if (updates.length === 0) return;
    lastSeen.set(documentId, updates.at(-1)!.id);
    Y.applyUpdate(document, Y.mergeUpdates(updates.map(({ update }) => update)), remote);
  }

  const sync: Extension<EditorContext> = {
    extensionName: 'postgres-sync',

    async onLoadDocument({ document, documentName }) {
      const loaded = await loadState(db, documentName);
      if (!loaded) throw new Error('Document not found');
      if (loaded.state) Y.applyUpdate(document, loaded.state, remote);
      lastSeen.set(documentName, loaded.lastId);
    },

    async afterLoadDocument({ document, documentName }) {
      await catchUp(document, documentName);
    },

    async onChange({ documentName, update, transactionOrigin, context }) {
      if (transactionOrigin === remote) return;
      queue(documentName, update, context?.userId ?? null);
    },

    async onAwarenessUpdate({
      documentName,
      awareness,
      added,
      updated,
      removed,
      transactionOrigin,
    }) {
      if (transactionOrigin === remote) return;
      const update = encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]);
      if (update.byteLength > maxAwarenessBytes) return;
      await announce({
        kind: 'awareness',
        documentId: documentName,
        instanceId,
        update: Buffer.from(update).toString('base64'),
      });
    },

    async onStoreDocument({ documentName }) {
      await flush(documentName);
      await compact(documentName, { newVersion: sealing.delete(documentName) });
    },

    async beforeUnloadDocument({ documentName }) {
      await flush(documentName);
    },

    async afterUnloadDocument({ documentName }) {
      lastSeen.delete(documentName);
    },
  };

  const hocuspocus = new Hocuspocus<EditorContext>({
    name: instanceId,
    quiet: true,
    debounce: 2000,
    maxDebounce: 10_000,
    extensions: [sync],

    async onAuthenticate({ requestHeaders, token, documentName, connectionConfig }) {
      const actor = await identify(
        token ? new Headers({ authorization: `Bearer ${token}` }) : requestHeaders,
        db,
      );
      if (!actor || !z.uuid().safeParse(documentName).success) throw new Error('Forbidden');
      const scopes = actor.grant?.scopes;
      if (scopes && !scopes.includes('documents:read')) throw new Error('Forbidden');
      const [document] = await db
        .select({ workspaceId: documents.workspaceId })
        .from(documents)
        .innerJoin(
          members,
          and(eq(members.workspaceId, documents.workspaceId), eq(members.userId, actor.id)),
        )
        .where(eq(documents.id, documentName));
      if (!document) throw new Error('Forbidden');
      connectionConfig.readOnly = scopes ? !scopes.includes('documents:write') : false;
      return { userId: actor.id, sessionId: actor.sessionId, workspaceId: document.workspaceId };
    },

    async connected({ connection, context }) {
      if (!context.workspaceId) return;
      const release = revocations.register({
        sessionId: context.sessionId ?? null,
        userId: context.userId,
        workspaceId: context.workspaceId,
        end: () => connection.webSocket.close(),
      });
      connection.onClose(release);
    },
  });

  async function onNotice(payload: string) {
    const parsed = Notice.safeParse(JSON.parse(payload));
    if (!parsed.success || parsed.data.instanceId === instanceId) return;
    const notice = parsed.data;
    const document = hocuspocus.documents.get(notice.documentId);
    if (!document || document.isLoading) return;
    if (notice.kind === 'update') {
      await catchUp(document, notice.documentId);
      return;
    }
    applyAwarenessUpdate(document.awareness, Buffer.from(notice.update, 'base64'), remote);
  }

  async function catchUpAll() {
    for (const [documentId, document] of hocuspocus.documents)
      if (!document.isLoading) await catchUp(document, documentId);
  }

  async function sweep() {
    const stale = await staleDocumentIds(db, new Date(Date.now() - staleAfter), 100);
    for (const documentId of stale) await compact(documentId);
    return stale.length;
  }

  return {
    hocuspocus,

    async start() {
      unlisten = await channel.listen(
        channelName,
        (payload) => {
          onNotice(payload).catch((error: unknown) =>
            logger.warn({ err: error }, 'failed to apply document change'),
          );
        },
        () => {
          catchUpAll().catch((error: unknown) =>
            logger.warn({ err: error }, 'failed to catch up documents'),
          );
        },
      );
      sweepTimer = setInterval(() => {
        sweep().catch((error: unknown) => logger.warn({ err: error }, 'document sweep failed'));
      }, sweepInterval);
      sweepTimer.unref();
    },

    async stop() {
      clearInterval(sweepTimer);
      hocuspocus.closeConnections();
      await Promise.all([...pending.keys()].map(flush));
      await Promise.all(flushing.values());
      await unlisten?.();
    },

    sweep,

    async edit(
      documentId: string,
      userId: string,
      change: (document: Y.Doc) => void,
      { newVersion = false } = {},
    ) {
      await flush(documentId);
      await compact(documentId);
      const connection = await hocuspocus.openDirectConnection(documentId, { userId });
      try {
        await connection.transact(change);
        if (newVersion) sealing.add(documentId);
      } finally {
        await connection.disconnect();
      }
      await flush(documentId);
      await compact(documentId, { newVersion: sealing.delete(documentId) });
    },

    async settle(documentId: string) {
      await flush(documentId);
      await compact(documentId);
    },
  };
}
