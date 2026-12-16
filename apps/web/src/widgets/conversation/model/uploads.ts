import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { Attachment } from '@/entities/message';
import { client, errorMessage } from '@/shared/api';
import { createStore, uuidv7 } from '@/shared/lib';

export type Upload = {
  key: string;
  name: string;
  preview: string | undefined;
  status: 'uploading' | 'done' | 'failed';
  attachment?: Attachment;
  error?: string;
};

export type Uploads = ReturnType<typeof useUploads>;

type Send = (file: File, signal: AbortSignal) => Promise<Attachment>;

const perMessage = 10;

async function imageSize(file: File) {
  if (!file.type.startsWith('image/')) return {};
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return {};
  }
}

export function uploadQueue() {
  const store = createStore<Upload[]>([]);
  const running = new Map<string, AbortController>();

  const update = (key: string, patch: Partial<Upload>) =>
    store.set(store.get().map((item) => (item.key === key ? { ...item, ...patch } : item)));

  const release = (item: Upload) => {
    running.get(item.key)?.abort();
    running.delete(item.key);
    if (item.preview) URL.revokeObjectURL(item.preview);
  };

  async function start(key: string, file: File, send: Send) {
    const controller = new AbortController();
    running.set(key, controller);
    try {
      update(key, { status: 'done', attachment: await send(file, controller.signal) });
    } catch (error) {
      if (!controller.signal.aborted) update(key, { status: 'failed', error: errorMessage(error) });
    } finally {
      running.delete(key);
    }
  }

  const clear = () => {
    store.get().forEach(release);
    store.set([]);
  };

  return {
    store,
    add: (files: File[], send: Send) => {
      const room = perMessage - store.get().length;
      if (files.length > room) toast.error(`Attach up to ${perMessage} files at a time`);
      const started = files.slice(0, Math.max(room, 0)).map((file) => ({
        file,
        key: uuidv7(),
        preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
      }));
      store.set([
        ...store.get(),
        ...started.map(({ file, key, preview }) => ({
          key,
          name: file.name,
          preview,
          status: 'uploading' as const,
        })),
      ]);
      for (const { key, file } of started) void start(key, file, send);
    },
    remove: (key: string) => {
      store
        .get()
        .filter((item) => item.key === key)
        .forEach(release);
      store.set(store.get().filter((item) => item.key !== key));
    },
    clear,
  };
}

export function useUploads(workspaceId: string) {
  const [queue] = useState(uploadQueue);
  const items = queue.store.useValue();
  useEffect(() => queue.clear, [queue]);

  const send: Send = async (file, signal) =>
    client.files.upload({ workspaceId, file, ...(await imageSize(file)) }, { signal });

  return {
    items,
    attachments: items.flatMap((item) => (item.attachment ? [item.attachment] : [])),
    busy: items.some((item) => item.status === 'uploading'),
    add: (files: File[]) => queue.add(files, send),
    remove: queue.remove,
    clear: queue.clear,
  };
}
