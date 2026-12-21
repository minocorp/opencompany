import type { Appearance, Scheme } from './protocol.ts';

export const systemScheme = (): Scheme =>
  matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

export function applyAppearance({ scheme, textSize }: Appearance) {
  const root = document.documentElement;
  root.classList.toggle('dark', scheme === 'dark');
  root.style.colorScheme = scheme;
  root.style.fontSize = `${textSize}px`;
}
