import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import type { StorybookConfig } from '@storybook/react-vite';

const emojibase = dirname(createRequire(import.meta.url).resolve('emojibase-data/en/data.json'));

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  addons: [
    '@storybook/addon-docs',
    '@storybook/addon-a11y',
    '@storybook/addon-themes',
    '@storybook/addon-vitest',
  ],
  framework: '@storybook/react-vite',
  staticDirs: [{ from: emojibase, to: '/emojibase/en' }],
  typescript: { docgenSpecifier: '@typescript/typescript6' },
};

export default config;
