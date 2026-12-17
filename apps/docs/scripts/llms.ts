import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fumadocsMdx } from 'fumadocs-mdx/vite';
import { runnerImport } from 'vite-plus';

const root = join(import.meta.dirname, '..');

const { module } = await runnerImport<typeof import('../src/lib/llms.ts')>('./src/lib/llms.ts', {
  root,
  plugins: [fumadocsMdx()],
});

for (const { path, text } of module.files) {
  const file = join(root, 'dist/client', path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}
