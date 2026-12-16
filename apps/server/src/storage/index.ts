import type { Config } from '../config.ts';
import { diskStorage } from './disk.ts';
import { s3Storage } from './s3.ts';

export type StoredFile = { id: string; name: string; contentType: string; size: number };

export type Storage = {
  put(file: StoredFile, content: Blob): Promise<void>;
  serve(file: StoredFile, range?: string | null): Promise<Response>;
  delete(id: string): Promise<void>;
};

export function createStorage(config: Config['storage']): Storage {
  return config.kind === 's3' ? s3Storage(config) : diskStorage(config.directory);
}
