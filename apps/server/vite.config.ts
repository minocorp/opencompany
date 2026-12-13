import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: 'src/main.ts',
    platform: 'node',
    format: 'esm',
    dts: false,
    sourcemap: true,
    deps: { alwaysBundle: [/^@opencompany\//] },
  },
});
