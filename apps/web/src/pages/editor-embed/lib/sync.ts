import { WebSocketStatus } from '@hocuspocus/provider';
import type { SyncStatus } from './protocol.ts';

export function syncStatusOf(status: WebSocketStatus, synced: boolean): SyncStatus {
  switch (status) {
    case WebSocketStatus.Connecting:
      return 'connecting';
    case WebSocketStatus.Connected:
      return synced ? 'synced' : 'connected';
    case WebSocketStatus.Disconnected:
      return 'offline';
  }
}
