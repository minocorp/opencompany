import { expect, test, vi } from 'vite-plus/test';

const { getItem } = vi.hoisted(() => {
  const getItem = vi.fn(() => null);
  vi.stubGlobal('localStorage', { getItem, setItem: vi.fn() });
  return { getItem };
});

vi.mock('@/shared/lib', () => import('../../../shared/lib/store.ts'));

const { rank } = await import('./frequent-emoji.ts');

test('ranks from the snapshot it is given without reading storage again', () => {
  getItem.mockClear();
  expect(rank(JSON.stringify({ '🎉': 3, '👀': 5 }), 3)).toEqual(['👀', '🎉', '👍']);
  expect(rank('', 2)).toEqual(['👍', '✅']);
  expect(getItem).not.toHaveBeenCalled();
});
