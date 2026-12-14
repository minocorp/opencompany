import type { Config } from '../config.ts';
import { diskStorage } from './disk.ts';
import type { Storage } from './file.ts';
import { s3Storage } from './s3.ts';

export function createStorage(config: Config['storage']): Storage {
  return config.kind === 's3' ? s3Storage(config) : diskStorage(config.directory);
}
