import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite-plus';
import { emojibase } from './emojibase.ts';

const server = 'http://localhost:3000';

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory: './src/app/routes',
      generatedRouteTree: './src/app/route-tree.gen.ts',
    }),
    react(),
    tailwindcss(),
    emojibase(),
  ],
  resolve: {
    alias: { '@': `${import.meta.dirname}/src` },
  },
  server: {
    proxy: {
      ...Object.fromEntries(
        [
          '/rpc',
          '/api',
          '/auth',
          '/oauth',
          '/.well-known',
          '/files',
          '/avatars',
          '/hooks',
          '/mcp',
          '/health',
        ].map((path) => [path, server]),
      ),
      '/collaboration': { target: server, ws: true },
      '/rpc/socket': { target: server, ws: true },
      '/rtc': { target: server, ws: true },
    },
  },
});
