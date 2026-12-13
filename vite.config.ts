import { defineConfig } from 'vite-plus';

export default defineConfig({
  lint: {
    ignorePatterns: ['**/dist/**', '**/coverage/**'],
    options: { typeAware: true, typeCheck: true },
  },
  fmt: {
    singleQuote: true,
  },
  test: {
    include: ['{apps,packages}/*/src/**/*.test.ts'],
  },
  staged: {
    '*': 'vp check --fix',
  },
});
