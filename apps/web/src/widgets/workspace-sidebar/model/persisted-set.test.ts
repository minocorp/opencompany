import { expect, test } from 'vite-plus/test';
import { storedFor } from './persisted-set.ts';

test('a new key reads its own items instead of keeping the previous key’s', () => {
  const previous = { key: 'pages:a', items: new Set(['a1']) };
  const load = (key: string) => new Set(key === 'pages:b' ? ['b1'] : []);
  expect(storedFor(previous, 'pages:a', load)).toBe(previous);
  expect(storedFor(previous, 'pages:b', load)).toEqual({ key: 'pages:b', items: new Set(['b1']) });
});
