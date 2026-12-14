export type StoredFile = { id: string; name: string; contentType: string; size: number };

export type Storage = {
  put(file: StoredFile, content: Blob): Promise<void>;
  serve(file: StoredFile, range?: string | null): Promise<Response>;
  delete(id: string): Promise<void>;
};

const inlineTypes =
  /^(?:image\/(?:png|jpeg|gif|webp|avif)|video\/(?:mp4|webm)|audio\/[\w.+-]+|application\/pdf)$/;

export function contentDisposition(file: StoredFile) {
  const kind = inlineTypes.test(file.contentType) ? 'inline' : 'attachment';
  return `${kind}; filename*=UTF-8''${encodeURIComponent(file.name)}`;
}

export function byteRange(header: string | null | undefined, size: number) {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2]) || size === 0) return null;
  const [, from = '', to = ''] = match;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : 'unsatisfiable';
}

export const immutable = 'private, max-age=31536000, immutable';
