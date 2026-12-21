import { WebSocketStatus } from '@hocuspocus/provider';
import { expect, test } from 'vite-plus/test';
import { syncStatusOf } from './sync.ts';

test('sync status follows the socket and the first handshake', () => {
  expect(syncStatusOf(WebSocketStatus.Connecting, false)).toBe('connecting');
  expect(syncStatusOf(WebSocketStatus.Connected, false)).toBe('connected');
  expect(syncStatusOf(WebSocketStatus.Connected, true)).toBe('synced');
  expect(syncStatusOf(WebSocketStatus.Disconnected, true)).toBe('offline');
});
