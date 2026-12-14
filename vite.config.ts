import { defineConfig } from 'vite-plus';

export default defineConfig({
  lint: {
    plugins: ['eslint', 'typescript', 'unicorn', 'oxc', 'import', 'react', 'jsx-a11y'],
    ignorePatterns: ['**/dist/**', '**/coverage/**', '**/storybook-static/**'],
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        files: ['packages/ui/src/components/**'],
        rules: {
          'jsx-a11y/click-events-have-key-events': 'off',
          'jsx-a11y/label-has-associated-control': 'off',
          'jsx-a11y/no-noninteractive-element-interactions': 'off',
          'jsx-a11y/prefer-tag-over-role': 'off',
        },
      },
    ],
  },
  fmt: {
    singleQuote: true,
  },
  test: {
    projects: [
      { test: { name: 'unit', include: ['{apps,packages}/*/src/**/*.test.ts'] } },
      'packages/ui',
    ],
  },
  staged: {
    '*': 'vp check --fix',
  },
});
