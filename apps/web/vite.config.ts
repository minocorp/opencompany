import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite-plus';
import { emojibase } from './emojibase.ts';

const server = 'http://localhost:3000';

const embed: Plugin = {
  name: 'opencompany:embed',
  configureServer(dev) {
    dev.middlewares.use((request, _response, next) => {
      if (request.url?.startsWith('/embed/editor/')) request.url = '/embed.html';
      next();
    });
  },
};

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
    embed,
  ],
  resolve: {
    alias: { '@': `${import.meta.dirname}/src` },
  },
  build: {
    rolldownOptions: {
      input: [`${import.meta.dirname}/index.html`, `${import.meta.dirname}/embed.html`],
    },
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
