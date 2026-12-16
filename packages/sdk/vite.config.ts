import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: { index: 'src/index.ts', bot: 'src/bot.ts', testing: 'src/testing.ts' },
    platform: 'node',
    format: 'esm',
    dts: { tsconfig: 'tsconfig.build.json' },
    sourcemap: true,
    // The workspace packages are not published, so their code ships inside the SDK.
    deps: { alwaysBundle: [/^@opencompany\//] },
  },
});
