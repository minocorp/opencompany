import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { cursorColor } from '@opencompany/editor';
import { collaborationUrl } from '@/shared/collaboration';
import { bridgeSocket } from '../lib/bridge-socket.ts';
import type { Host } from '../lib/host.ts';
import type { Collaborator, Person } from '../lib/protocol.ts';
import { syncStatusOf } from '../lib/sync.ts';

export type EmbedSession = ReturnType<typeof createEmbedSession>;

export function createEmbedSession(host: Host, documentId: string, person: Person) {
  const document = new Y.Doc();
  const socket = new HocuspocusProviderWebsocket({
    url: collaborationUrl(),
    WebSocketPolyfill: bridgeSocket(host),
    autoConnect: false,
  });
  const provider = new HocuspocusProvider({
    websocketProvider: socket,
    name: documentId,
    document,
  });
  const user: Collaborator = { ...person, color: cursorColor(person.id) };
  provider.setAwarenessField('user', user);
  return {
    document,
    provider,
    user,
    sync: () => ({
      status: syncStatusOf(socket.status, provider.synced),
      unsynced: provider.unsyncedChanges,
    }),
    open() {
      provider.attach();
      void socket.connect();
      return () => {
        provider.detach();
        socket.disconnect();
      };
    },
  };
}
