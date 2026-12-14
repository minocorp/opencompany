import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { contentDisposition, immutable, type Storage } from './file.ts';

export function diskStorage(directory: string): Storage {
  const root = resolve(directory);
  const pathOf = (id: string) => join(root, id.slice(-2), id);

  return {
    async put(file, content) {
      const path = pathOf(file.id);
      const partial = `${path}.${randomUUID()}.part`;
      await mkdir(dirname(path), { recursive: true });
      try {
        await pipeline(Readable.fromWeb(content.stream()), createWriteStream(partial));
        await rename(partial, path);
      } catch (error) {
        await rm(partial, { force: true });
        throw error;
      }
    },

    async serve(file) {
      const stream = Readable.toWeb(
        createReadStream(pathOf(file.id)),
      ) as ReadableStream<Uint8Array>;
      return new Response(stream, {
        headers: {
          'Content-Type': file.contentType,
          'Content-Length': String(file.size),
          'Content-Disposition': contentDisposition(file),
          'Cache-Control': immutable,
        },
      });
    },

    async delete(id) {
      await rm(pathOf(id), { force: true });
    },
  };
}
