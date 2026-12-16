import type { Attachment } from '../api/messages.ts';
import { extensionLanguages } from './languages.ts';

export type ViewerKind = 'image' | 'video' | 'pdf' | 'text' | 'markdown' | 'csv';

const imageTypes = /^image\/(?:png|jpeg|gif|webp|avif)$/;
const videoTypes = /^video\/(?:mp4|webm)$/;

export const fileUrl = (attachment: Pick<Attachment, 'id' | 'name'>) =>
  `/files/${attachment.id}/${encodeURIComponent(attachment.name)}`;

const textTypes =
  /^(?:text\/|application\/(?:json|xml|x-yaml|yaml|javascript|x-sh|sql|toml)(?:$|;))/;

const extensionOf = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

export function languageOf({ name }: Pick<Attachment, 'name'>) {
  return extensionLanguages[extensionOf(name)] ?? 'plaintext';
}

export function viewerKind({
  contentType,
  name,
}: Pick<Attachment, 'contentType' | 'name'>): ViewerKind | null {
  if (imageTypes.test(contentType)) return 'image';
  if (videoTypes.test(contentType)) return 'video';
  if (contentType === 'application/pdf') return 'pdf';
  const extension = extensionOf(name);
  if (extension === 'md' || extension === 'markdown' || contentType === 'text/markdown')
    return 'markdown';
  if (extension === 'csv' || contentType === 'text/csv') return 'csv';
  if (extension in extensionLanguages || textTypes.test(contentType)) return 'text';
  return null;
}

export const isAudio = ({ contentType }: Pick<Attachment, 'contentType'>) =>
  /^audio\/(?:mpeg|mp4|ogg|wav|webm|aac|flac)$/.test(contentType);

export function fitWithin(
  size: { width: number | null; height: number | null },
  bounds: { width: number; height: number },
) {
  if (!size.width || !size.height) return undefined;
  const scale = Math.min(1, bounds.width / size.width, bounds.height / size.height);
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
}
