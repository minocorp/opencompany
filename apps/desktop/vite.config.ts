import { defineConfig } from 'vite-plus';

const node = (entry: string, file: string) => ({
  entry: { [file]: entry },
  platform: 'node' as const,
  format: 'cjs' as const,
  dts: false,
  sourcemap: true,
  // Configs build in parallel, and file names never change, so none of them cleans dist.
  clean: false,
  // Everything ships inside the bundle, so the packaged app needs no node_modules.
  deps: { neverBundle: ['electron'], onlyBundle: false as const },
});

// Each page script is a classic script: the pages allow no inline code and no modules.
const page = (name: string) => ({
  entry: { [name]: `src/pages/${name}.ts` },
  outDir: 'dist/pages',
  platform: 'browser' as const,
  format: 'iife' as const,
  dts: false,
  clean: false,
});

export default defineConfig({
  // `pnpm e2e` drives the built app against a test server; it needs the web app built first.
  test: {
    include: ['e2e/**/*.e2e.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
  pack: [
    {
      ...node('src/main/index.ts', 'main'),
      copy: [
        { from: 'build/icon.png', to: 'dist' },
        { from: 'src/pages/*.{html,css}', to: 'dist/pages' },
      ],
    },
    // A sandboxed preload can load no other file, so it is built alone, in one piece.
    node('src/preload/index.ts', 'preload'),
    page('setup'),
    page('offline'),
    page('picker'),
  ],
});
