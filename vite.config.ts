import { defineConfig } from 'vite-plus';

const layers = ['app', 'pages', 'widgets', 'features', 'entities', 'shared'];

type Rule = 'off' | ['error', unknown];

function boundary(layer: string): Rule {
  const above = layers.slice(0, layers.indexOf(layer) + 1);
  return [
    'error',
    {
      patterns: [
        {
          group: above.map((name) => `@/${name}/**`),
          message: `${layer} imports only from lower layers, and from its own slice through relative paths`,
        },
        {
          regex: '^@/(shared|entities|features|widgets|pages)/[^/]+/.+',
          message: 'Import a slice or shared segment through its public index',
        },
      ],
    },
  ];
}

export default defineConfig({
  lint: {
    plugins: ['eslint', 'typescript', 'unicorn', 'oxc', 'import', 'react', 'jsx-a11y'],
    ignorePatterns: [
      '**/dist/**',
      '**/coverage/**',
      '**/storybook-static/**',
      '**/*.gen.ts',
      'docs/mobile/mockup/**',
    ],
    options: { typeAware: true, typeCheck: true },
    rules: {
      'jsx-a11y/prefer-tag-over-role': 'off',
      'jsx-a11y/media-has-caption': 'off',
      'import/default': 'off',
      'react/rules-of-hooks': 'error',
      'typescript/no-misused-promises': 'error',
      'typescript/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
    overrides: [
      ...layers.map((layer) => ({
        files: [`apps/web/src/${layer}/**`],
        rules: { 'no-restricted-imports': boundary(layer) } as Record<string, Rule>,
      })),
      {
        files: ['packages/ui/src/components/**'],
        rules: {
          'jsx-a11y/click-events-have-key-events': 'off',
          'jsx-a11y/label-has-associated-control': 'off',
          'jsx-a11y/no-noninteractive-element-interactions': 'off',
        } as Record<string, Rule>,
      },
    ],
  },
  fmt: {
    singleQuote: true,
    ignorePatterns: ['**/*.gen.ts', 'charts/*/templates/**'],
  },
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['{apps,packages}/*/src/**/*.test.ts'],
          hookTimeout: 30_000,
        },
      },
      'packages/ui',
    ],
  },
  staged: {
    '*': 'vp check --fix',
  },
});
