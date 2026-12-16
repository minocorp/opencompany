import { HocuspocusProvider, WebSocketStatus } from '@hocuspocus/provider';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import * as Y from 'yjs';
import { cursorColor } from '@opencompany/editor';
import type { Viewer } from '@/entities/session';

export type Peer = { clientId: number; id: string; name: string; color: string };

export type DocumentSession = {
  document: Y.Doc;
  provider: HocuspocusProvider;
  user: Omit<Peer, 'clientId'>;
};

const collaborationUrl = () =>
  `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/collaboration`;

const unclaimedGrace = 1000;

type Entry = { session: DocumentSession; holders: number; closing: number | undefined };

const open = new Map<string, Entry>();

function close(key: string, entry: Entry) {
  entry.closing = window.setTimeout(() => {
    open.delete(key);
    entry.session.provider.destroy();
    entry.session.document.destroy();
  }, unclaimedGrace);
}

function sessionFor(documentId: string, user: Omit<Peer, 'clientId'>) {
  const key = `${documentId}:${user.id}`;
  const existing = open.get(key);
  if (existing) return { key, entry: existing };
  const document = new Y.Doc();
  const provider = new HocuspocusProvider({ url: collaborationUrl(), name: documentId, document });
  provider.setAwarenessField('user', user);
  const entry: Entry = { session: { document, provider, user }, holders: 0, closing: undefined };
  open.set(key, entry);
  close(key, entry);
  return { key, entry };
}

function hold(key: string, entry: Entry) {
  window.clearTimeout(entry.closing);
  entry.holders += 1;
  return () => {
    entry.holders -= 1;
    if (entry.holders === 0) close(key, entry);
  };
}

export function useDocumentSession(documentId: string, viewer: Viewer) {
  const opened = useMemo(
    () =>
      sessionFor(documentId, { id: viewer.id, name: viewer.name, color: cursorColor(viewer.id) }),
    [documentId, viewer.id, viewer.name],
  );
  useEffect(() => hold(opened.key, opened.entry), [opened]);
  return opened.entry.session;
}

function subscribeTo(provider: HocuspocusProvider, events: string[]) {
  return (listener: () => void) => {
    for (const event of events) provider.on(event, listener);
    return () => {
      for (const event of events) provider.off(event, listener);
    };
  };
}

export function useSynced(provider: HocuspocusProvider) {
  return useSyncExternalStore(subscribeTo(provider, ['synced', 'status']), () => provider.synced);
}

export function useConnected(provider: HocuspocusProvider) {
  return useSyncExternalStore(
    subscribeTo(provider, ['status']),
    () => provider.configuration.websocketProvider.status === WebSocketStatus.Connected,
  );
}

export function usePeers(session: DocumentSession) {
  const [peers, setPeers] = useState<Peer[]>([]);
  useEffect(() => {
    const awareness = session.provider.awareness;
    if (!awareness) return;
    const read = () => {
      const seen = new Set<string>();
      const next: Peer[] = [];
      for (const [clientId, state] of awareness.getStates()) {
        const user = (state as { user?: Omit<Peer, 'clientId'> }).user;
        if (!user || clientId === awareness.clientID || seen.has(user.id)) continue;
        seen.add(user.id);
        next.push({ clientId, ...user });
      }
      setPeers(next);
    };
    read();
    awareness.on('change', read);
    return () => awareness.off('change', read);
  }, [session]);
  return peers;
}
