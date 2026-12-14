import { queryOptions } from '@tanstack/react-query';
import type { Attachment } from './messages.ts';
import { fileUrl } from '../lib/files.ts';

async function readStart(file: Attachment, limit: number) {
  const response = await fetch(fileUrl(file), { headers: { range: `bytes=0-${limit - 1}` } });
  if (!response.ok) throw new Error('Could not load the file');
  const bytes = new Uint8Array(await response.arrayBuffer()).subarray(0, limit);
  return {
    text: new TextDecoder().decode(bytes, { stream: bytes.length < file.size }),
    remaining: Math.max(0, file.size - bytes.length),
  };
}

export const fileTextQuery = (file: Attachment, limit: number) =>
  queryOptions({
    queryKey: ['file-text', file.id, limit],
    queryFn: () => readStart(file, limit),
    staleTime: Infinity,
  });
