import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { invalidateSoon } from './invalidate.ts';

afterEach(() => vi.unstubAllGlobals());

test('many changes in one frame refetch each query once', () => {
  const frames: (() => void)[] = [];
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  for (let index = 0; index < 50; index++) invalidateSoon(queryClient, ['issues']);
  invalidateSoon(queryClient, ['labels']);
  expect(invalidate).not.toHaveBeenCalled();
  expect(frames).toHaveLength(1);
  frames[0]!();
  expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
    ['issues'],
    ['labels'],
  ]);
  invalidateSoon(queryClient, ['issues']);
  expect(frames).toHaveLength(2);
});
