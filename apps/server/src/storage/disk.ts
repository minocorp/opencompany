import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Storage } from './index.ts';
import { byteRange, contentDisposition, immutable } from './serve.ts';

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

    async serve(file, rangeHeader) {
      const headers = {
        'Content-Type': file.contentType,
        'Content-Disposition': contentDisposition(file),
        'Cache-Control': immutable,
        'Accept-Ranges': 'bytes',
      };
      const range = byteRange(rangeHeader, file.size);
      if (range === 'unsatisfiable')
        return new Response(null, {
          status: 416,
          headers: { ...headers, 'Content-Range': `bytes */${file.size}` },
        });
      const stream = Readable.toWeb(
        createReadStream(pathOf(file.id), range ?? {}),
      ) as ReadableStream<Uint8Array>;
      if (!range)
        return new Response(stream, {
          headers: { ...headers, 'Content-Length': String(file.size) },
        });
      return new Response(stream, {
        status: 206,
        headers: {
          ...headers,
          'Content-Length': String(range.end - range.start + 1),
          'Content-Range': `bytes ${range.start}-${range.end}/${file.size}`,
        },
      });
    },

    async delete(id) {
      await rm(pathOf(id), { force: true });
    },
  };
}
