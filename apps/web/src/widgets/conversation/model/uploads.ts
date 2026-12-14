import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { Attachment } from '@/entities/message';
import { client, errorMessage } from '@/shared/api';
import { uuidv7 } from '@/shared/lib';

export type Upload = {
  key: string;
  name: string;
  preview: string | undefined;
  status: 'uploading' | 'done' | 'failed';
  attachment?: Attachment;
  error?: string;
};

export type Uploads = ReturnType<typeof useUploads>;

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

export function useUploads(workspaceId: string) {
  const [items, setItems] = useState<Upload[]>([]);
  const [previews] = useState(() => new Set<string>());

  useEffect(
    () => () => {
      for (const url of previews) URL.revokeObjectURL(url);
    },
    [previews],
  );

  const update = (key: string, patch: Partial<Upload>) =>
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  const release = (item: Upload) => {
    if (!item.preview) return;
    URL.revokeObjectURL(item.preview);
    previews.delete(item.preview);
  };

  async function start(file: File) {
    const key = uuidv7();
    const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
    if (preview) previews.add(preview);
    setItems((list) => [...list, { key, name: file.name, preview, status: 'uploading' }]);
    try {
      const attachment = await client.files.upload({
        workspaceId,
        file,
        ...(await imageSize(file)),
      });
      update(key, { status: 'done', attachment });
    } catch (error) {
      update(key, { status: 'failed', error: errorMessage(error) });
    }
  }

  return {
    items,
    attachments: items.flatMap((item) => (item.attachment ? [item.attachment] : [])),
    busy: items.some((item) => item.status === 'uploading'),
    add: (files: File[]) => {
      const room = perMessage - items.length;
      if (files.length > room) toast.error(`Attach up to ${perMessage} files at a time`);
      for (const file of files.slice(0, Math.max(room, 0))) void start(file);
    },
    remove: (key: string) => {
      items.filter((item) => item.key === key).forEach(release);
      setItems((list) => list.filter((item) => item.key !== key));
    },
    clear: () => {
      items.forEach(release);
      setItems([]);
    },
  };
}
