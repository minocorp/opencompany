import type { Editor } from '@tiptap/core';
import { useEffect } from 'react';
import { peersFrom, samePeers, type Peer } from '@/shared/collaboration';
import { sameState, stateOf } from '../lib/commands.ts';
import type { Host } from '../lib/host.ts';
import type { EditorState } from '../lib/protocol.ts';
import type { EmbedSession } from './session.ts';

const providerEvents = ['status', 'synced', 'unsyncedChanges'];

export function useStateReports(host: Host, editor: Editor | null) {
  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    let last: EditorState | null = null;
    const report = () => {
      frame = 0;
      const next = stateOf(editor);
      if (sameState(last, next)) return;
      last = next;
      host.post({ type: 'state', ...next });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(report);
    };
    schedule();
    editor.on('transaction', schedule);
    return () => {
      editor.off('transaction', schedule);
      cancelAnimationFrame(frame);
    };
  }, [host, editor]);
}

export function useSessionReports(host: Host, session: EmbedSession) {
  useEffect(() => {
    const { provider } = session;
    let last = '';
    const reportSync = () => {
      const sync = session.sync();
      const key = `${sync.status}:${sync.unsynced > 0}`;
      if (key === last) return;
      last = key;
      host.post({ type: 'sync', ...sync });
    };
    const reportFailure = ({ reason }: { reason: string }) =>
      host.post({ type: 'error', message: reason });
    reportSync();
    for (const event of providerEvents) provider.on(event, reportSync);
    provider.on('authenticationFailed', reportFailure);
    return () => {
      for (const event of providerEvents) provider.off(event, reportSync);
      provider.off('authenticationFailed', reportFailure);
    };
  }, [host, session]);

  useEffect(() => {
    const awareness = session.provider.awareness;
    if (!awareness) return;
    let last: Peer[] = [];
    const report = () => {
      const next = peersFrom(awareness.getStates(), awareness.clientID);
      if (samePeers(last, next)) return;
      last = next;
      host.post({ type: 'peers', peers: next.map(({ id, name, color }) => ({ id, name, color })) });
    };
    report();
    awareness.on('change', report);
    return () => awareness.off('change', report);
  }, [host, session]);
}
