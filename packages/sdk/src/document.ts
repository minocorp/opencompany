import { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { blocksOf, markdownBlocks, suggest } from '@opencompany/editor';
import { createClient, type ClientOptions } from './client.ts';

export type DocumentBlock = { id: string; type: string; markdown: string };

export type TextEdit = { find: string; replace: string };

export type Placement = { after: string } | { before: string } | 'start' | 'end';

export type DocumentSession = {
  readonly documentId: string;
  readonly writable: boolean;
  read(): string;
  blocks(): DocumentBlock[];
  edit(edits: TextEdit[], options?: { suggest?: boolean }): void;
  insert(markdown: string, placement?: Placement): string[];
  replace(blockId: string, markdown: string): string[];
  remove(blockId: string): void;
  focus(blockId: string | null): void;
  onChange(listener: () => void): () => void;
  close(): Promise<void>;
};

const colors = [
  '#e5484d',
  '#f76b15',
  '#ffc53d',
  '#30a46c',
  '#12a594',
  '#0090ff',
  '#6e56cf',
  '#d6409f',
];

function colorOf(userId: string) {
  let hash = 0;
  for (const character of userId) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return colors[Math.abs(hash) % colors.length]!;
}

function firstText(element: Y.XmlElement): Y.XmlText | null {
  for (const child of element.toArray()) {
    if (child instanceof Y.XmlText) return child;
    if (child instanceof Y.XmlElement) {
      const found = firstText(child);
      if (found) return found;
    }
  }
  return null;
}

function occurrences(text: string, find: string) {
  let count = 0;
  for (let at = text.indexOf(find); at !== -1; at = text.indexOf(find, at + 1)) count += 1;
  return count;
}

function collaborationUrl(base: string | URL) {
  const url = new URL('/collaboration', base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export async function openDocument(
  connection: ClientOptions,
  documentId: string,
  options: { issueKeys?: string[]; timeout?: number } = {},
): Promise<DocumentSession> {
  const me = await createClient(connection).users.me();
  const document = new Y.Doc();
  const fragment = document.getXmlFragment('default');
  const ids = new WeakMap<Y.XmlElement, string>();
  const elements = new Map<string, Y.XmlElement>();
  let nextId = 0;

  const idOf = (element: Y.XmlElement) => {
    const known = ids.get(element);
    if (known) return known;
    const id = `b${++nextId}`;
    ids.set(element, id);
    elements.set(id, element);
    return id;
  };

  const provider = new HocuspocusProvider({
    url: collaborationUrl(connection.url),
    name: documentId,
    document,
    token: connection.token,
  });

  await new Promise<void>((resolve, reject) => {
    const fail = (error: Error) => {
      clearTimeout(timer);
      provider.destroy();
      document.destroy();
      reject(error);
    };
    const timer = setTimeout(
      () => fail(new Error('Timed out opening the document')),
      options.timeout ?? 15_000,
    );
    provider.on('synced', () => {
      clearTimeout(timer);
      resolve();
    });
    provider.on('authenticationFailed', ({ reason }: { reason: string }) =>
      fail(new Error(`Could not open the document: ${reason}`)),
    );
  });
  provider.setAwarenessField('user', { id: me.id, name: me.name, color: colorOf(me.id) });

  const writable = provider.authorizedScope !== 'readonly';

  const requireWritable = () => {
    if (!writable) throw new Error('This bot may only read documents (it needs documents:write)');
  };

  const indexOf = (element: Y.XmlElement) => fragment.toArray().indexOf(element);

  const elementOf = (blockId: string) => {
    const element = elements.get(blockId);
    if (!element || indexOf(element) === -1)
      throw new Error(`No block ${blockId}: it was removed, read blocks() again`);
    return element;
  };

  const replaceAt = (blockId: string, markdown: string, suggested = false) => {
    const index = indexOf(elementOf(blockId));
    fragment.delete(index, 1);
    const created = insertAt(index, markdown, suggested);
    if (created.length !== 1) return created;
    const element = elements.get(created[0]!)!;
    elements.delete(created[0]!);
    elements.set(blockId, element);
    ids.set(element, blockId);
    return [blockId];
  };

  const blocks = () =>
    blocksOf(document).map(({ element, type, markdown }) => ({
      id: idOf(element),
      type,
      markdown,
    }));

  const insertAt = (index: number, markdown: string, suggested = false) => {
    const created = markdownBlocks(markdown, {
      ...(options.issueKeys && { issueKeys: options.issueKeys }),
      ...(suggested && { suggestedBy: me.id }),
    });
    if (created.length > 0) fragment.insert(index, created);
    return fragment
      .toArray()
      .slice(index, index + created.length)
      .map((element) => idOf(element as Y.XmlElement));
  };

  const positionOf = (placement: Placement) => {
    if (placement === 'start') return 0;
    if (placement === 'end') return fragment.length;
    if ('after' in placement) return indexOf(elementOf(placement.after)) + 1;
    return indexOf(elementOf(placement.before));
  };

  return {
    documentId,
    writable,

    read: () =>
      blocks()
        .map(({ markdown }) => markdown)
        .filter(Boolean)
        .join('\n\n'),

    blocks,

    edit(edits, { suggest: suggested = false } = {}) {
      requireWritable();
      const current = blocks();
      const planned = edits.map(({ find, replace }) => {
        if (find === '') throw new Error('find must not be empty');
        const matches = current.filter((block) => block.markdown.includes(find));
        const total = matches.reduce((sum, block) => sum + occurrences(block.markdown, find), 0);
        if (total === 0) throw new Error(`Could not find: ${find}`);
        if (total > 1)
          throw new Error(`Found ${total} places with: ${find}. Include more text to pick one.`);
        const block = matches[0]!;
        return {
          block,
          markdown: suggested
            ? suggest(block.markdown, find, replace)
            : block.markdown.replace(find, () => replace),
        };
      });
      const touched = new Set(planned.map(({ block }) => block.id));
      if (touched.size !== planned.length)
        throw new Error('Two edits change the same block; combine them into one');
      document.transact(() => {
        for (const { block, markdown } of planned) replaceAt(block.id, markdown, suggested);
      });
    },

    insert(markdown, placement = 'end') {
      requireWritable();
      let created: string[] = [];
      document.transact(() => {
        created = insertAt(positionOf(placement), markdown);
      });
      return created;
    },

    replace(blockId, markdown) {
      requireWritable();
      let created: string[] = [];
      document.transact(() => {
        created = replaceAt(blockId, markdown);
      });
      return created;
    },

    remove(blockId) {
      requireWritable();
      fragment.delete(indexOf(elementOf(blockId)), 1);
    },

    focus(blockId) {
      const text = blockId ? firstText(elementOf(blockId)) : null;
      provider.setAwarenessField(
        'cursor',
        text
          ? {
              anchor: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, 0)),
              head: Y.relativePositionToJSON(
                Y.createRelativePositionFromTypeIndex(text, text.length),
              ),
            }
          : null,
      );
    },

    onChange(listener) {
      const handler = (_update: Uint8Array, origin: unknown) => {
        if (origin === provider) listener();
      };
      document.on('update', handler);
      return () => document.off('update', handler);
    },

    async close() {
      const deadline = Date.now() + 10_000;
      while (provider.hasUnsyncedChanges && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 20));
      provider.destroy();
      document.destroy();
    },
  };
}
