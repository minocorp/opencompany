import { QueryClient } from '@tanstack/react-query';
import { expect, test, vi } from 'vite-plus/test';
import { handleMemberEvent } from './events.ts';

const { key } = vi.hoisted(() => ({
  key:
    (...path: string[]) =>
    (options?: { input?: unknown }) =>
      options ? [path, options] : [path],
}));

vi.mock('@/shared/api', () => ({
  orpc: {
    members: { list: { key: key('members', 'list') } },
    users: { me: { key: key('users', 'me') } },
    bots: {
      list: { key: key('bots', 'list') },
      get: { key: key('bots', 'get') },
      resource: { key: key('bots', 'resource') },
    },
    tools: { key: key('tools') },
  },
}));

type WorkspaceEvent = Parameters<typeof handleMemberEvent>[0];

function refreshedBy(event: { type: string; data: object }) {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  handleMemberEvent(event as WorkspaceEvent, { queryClient, workspaceId: 'w', viewerId: 'v' });
  return invalidate.mock.calls.map(([filters]) => filters?.queryKey);
}

test('a bot change refreshes what the bot offers: its tools, profile and app', () => {
  expect(refreshedBy({ type: 'bot.updated', data: { botId: 'b' } })).toEqual(
    expect.arrayContaining([[['tools']], [['bots', 'get']], [['bots', 'resource']]]),
  );
});

test('bot actions refresh when the bots in reach or the viewer role change', () => {
  for (const type of [
    'channel.member_joined',
    'channel.member_left',
    'call.updated',
    'member.role_changed',
  ])
    expect(refreshedBy({ type, data: { userId: 'u' } })).toContainEqual([['tools']]);
  expect(refreshedBy({ type: 'channel.read', data: {} })).not.toContainEqual([['tools']]);
});
