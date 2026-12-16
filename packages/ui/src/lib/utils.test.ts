import { expect, test } from 'vite-plus/test';
import { cn } from './utils.ts';

test('the text sizes from tokens.css merge as sizes, not colors', () => {
  expect(cn('font-mono text-code', 'text-foreground')).toBe('font-mono text-code text-foreground');
  expect(cn('text-2xs text-muted-foreground', 'text-md')).toBe('text-muted-foreground text-md');
  expect(cn('text-sm', 'text-code')).toBe('text-code');
});
