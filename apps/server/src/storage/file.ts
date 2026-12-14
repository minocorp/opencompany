export type StoredFile = { id: string; name: string; contentType: string; size: number };

export type Storage = {
  put(file: StoredFile, content: Blob): Promise<void>;
  serve(file: StoredFile): Promise<Response>;
  delete(id: string): Promise<void>;
};

const inlineTypes =
  /^(?:image\/(?:png|jpeg|gif|webp|avif)|video\/(?:mp4|webm)|audio\/[\w.+-]+|application\/pdf)$/;

export function contentDisposition(file: StoredFile) {
  const kind = inlineTypes.test(file.contentType) ? 'inline' : 'attachment';
  return `${kind}; filename*=UTF-8''${encodeURIComponent(file.name)}`;
}

export const immutable = 'private, max-age=31536000, immutable';
