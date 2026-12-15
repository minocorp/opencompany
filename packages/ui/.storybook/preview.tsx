import type { Preview } from '@storybook/react-vite';
import { withThemeByClassName } from '@storybook/addon-themes';
import '../src/styles/globals.css';

const preview: Preview = {
  decorators: [
    withThemeByClassName({ themes: { light: '', dark: 'dark' }, defaultTheme: 'light' }),
  ],
  parameters: {
    a11y: { test: 'error' },
    layout: 'centered',
    options: {
      storySort: { order: ['Foundations', 'Primitives', 'Components'] },
    },
  },
  tags: ['autodocs'],
};

export default preview;
