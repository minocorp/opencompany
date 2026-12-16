import { HocuspocusProvider, WebSocketStatus } from '@hocuspocus/provider';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import * as Y from 'yjs';
import { cursorColor } from '@opencompany/editor';
import type { Viewer } from '@/entities/session';
import { peersFrom, samePeers, type Peer } from '../lib/peers.ts';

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
  const subscribe = useMemo(() => subscribeTo(provider, ['synced', 'status']), [provider]);
  return useSyncExternalStore(subscribe, () => provider.synced);
}

export function useConnected(provider: HocuspocusProvider) {
  const subscribe = useMemo(() => subscribeTo(provider, ['status']), [provider]);
  return useSyncExternalStore(
    subscribe,
    () => provider.configuration.websocketProvider.status === WebSocketStatus.Connected,
  );
}

export function usePeers(session: DocumentSession) {
  const [peers, setPeers] = useState<Peer[]>([]);
  useEffect(() => {
    const awareness = session.provider.awareness;
    if (!awareness) return;
    const read = () => {
      const next = peersFrom(awareness.getStates(), awareness.clientID);
      setPeers((current) => (samePeers(current, next) ? current : next));
    };
    read();
    awareness.on('change', read);
    return () => awareness.off('change', read);
  }, [session]);
  return peers;
}
