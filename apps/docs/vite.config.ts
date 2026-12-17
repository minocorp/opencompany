import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { fumadocsMdx } from 'fumadocs-mdx/vite';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  plugins: [
    fumadocsMdx(),
    tailwindcss(),
    tanstackStart({
      // Every page becomes a file, so the site needs no server. Links are followed, and a dead one fails the build.
      prerender: { enabled: true, crawlLinks: true, failOnError: true, autoSubfolderIndex: false },
      pages: [{ path: '/' }, { path: '/404' }, { path: '/api/search' }],
    }),
    react(),
  ],
});
