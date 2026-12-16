import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { Message } from '../api/messages.ts';
import { refreshThread, storeMessage } from './cache.ts';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/shared/api', () => ({ client: { messages: { get } } }));
vi.mock('../api/messages.ts', () => ({
  messageQuery: (messageId: string) => ({ queryKey: ['message', messageId] }),
  messagesQuery: (channelId: string) => ({ queryKey: ['messages', channelId] }),
  repliesQuery: (threadId: string) => ({ queryKey: ['replies', threadId] }),
}));

const channelId = 'c';

const message = (id: string, threadId: string | null = null) =>
  ({ id, channelId, threadId, alsoInChannel: false }) as unknown as Message;

const idsIn = (queryClient: QueryClient, key: unknown[]) =>
  queryClient
    .getQueryData<{ pages: Message[][] }>(key)!
    .pages.flat()
    .map(({ id }) => id);

function loaded(key: unknown[], pages: Message[][]) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(key, { pages, pageParams: pages.map(() => undefined) });
  return queryClient;
}

// Message ids are uuidv7 made by the sender, so a message can reach the cache after one
// with a later id: two people send at about the same time and the earlier id commits last.
describe('storeMessage', () => {
  it('puts a new channel message first', () => {
    const queryClient = loaded(['messages', channelId], [[message('m2'), message('m1')]]);
    storeMessage(queryClient, message('m3'));
    expect(idsIn(queryClient, ['messages', channelId])).toEqual(['m3', 'm2', 'm1']);
  });

  it('keeps a channel message that arrives after a newer one', () => {
    const queryClient = loaded(['messages', channelId], [[message('m3'), message('m1')]]);
    storeMessage(queryClient, message('m2'));
    expect(idsIn(queryClient, ['messages', channelId])).toEqual(['m3', 'm2', 'm1']);
  });

  it('keeps a reply that arrives after a newer one', () => {
    const queryClient = loaded(['replies', 't'], [[message('r1', 't'), message('r3', 't')]]);
    storeMessage(queryClient, message('r2', 't'));
    expect(idsIn(queryClient, ['replies', 't'])).toEqual(['r1', 'r2', 'r3']);
  });
});

describe('refreshThread', () => {
  beforeEach(() => get.mockReset());

  it('fetches the root only when it is shown', async () => {
    const queryClient = new QueryClient();
    await refreshThread(queryClient, message('r1', 't'));
    expect(get).not.toHaveBeenCalled();
  });

  it('updates a loaded root and ignores a failed fetch', async () => {
    const queryClient = loaded(['messages', channelId], [[message('t')]]);
    const root = { ...message('t'), replyCount: 1 };
    get.mockResolvedValueOnce(root);
    await refreshThread(queryClient, message('r1', 't'));
    expect(queryClient.getQueryData(['message', 't'])).toBe(root);
    get.mockRejectedValueOnce(new Error('gone'));
    await expect(refreshThread(queryClient, message('r2', 't'))).resolves.toBeUndefined();
  });
});
