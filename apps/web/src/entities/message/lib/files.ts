import type { Attachment } from '../api/messages.ts';

const previewable = /^image\/(?:png|jpeg|gif|webp|avif)$/;

export const fileUrl = (attachment: Pick<Attachment, 'id' | 'name'>) =>
  `/files/${attachment.id}/${encodeURIComponent(attachment.name)}`;

export const isPreviewable = (attachment: Pick<Attachment, 'contentType'>) =>
  previewable.test(attachment.contentType);

export function fitWithin(
  size: { width: number | null; height: number | null },
  bounds: { width: number; height: number },
) {
  if (!size.width || !size.height) return undefined;
  const scale = Math.min(1, bounds.width / size.width, bounds.height / size.height);
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
}
