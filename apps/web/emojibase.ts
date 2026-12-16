import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite-plus';

const files = ['data.json', 'messages.json'];
const base = '/emojibase/en/';
const resolve = createRequire(import.meta.url).resolve;
const read = (file: string) => readFile(resolve(`emojibase-data/en/${file}`));

export function emojibase(): Plugin {
  return {
    name: 'opencompany:emojibase',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = request.url?.startsWith(base) && request.url.slice(base.length);
        if (!file || !files.includes(file)) return next();
        read(file).then((data) => {
          response.setHeader('Content-Type', 'application/json');
          response.end(data);
        }, next);
      });
    },
    async generateBundle() {
      for (const file of files) {
        this.emitFile({
          type: 'asset',
          fileName: `emojibase/en/${file}`,
          source: await read(file),
        });
      }
    },
  };
}
