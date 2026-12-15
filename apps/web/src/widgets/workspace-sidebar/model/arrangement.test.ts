import { expect, test } from 'vite-plus/test';
import type { Channel } from '@/entities/channel';
import { arrange, uncategorized } from './arrangement.ts';

const room = (id: string, position: string | null) =>
  ({ id, name: id, position, categoryId: null }) as Channel;

test('a channel moved above the first one stays first', () => {
  const { channels } = arrange(
    [],
    [room('general', 'a0'), room('design', 'a1'), room('random', 'Zz')],
  );
  expect(channels[uncategorized]).toEqual(['random', 'general', 'design']);
});
