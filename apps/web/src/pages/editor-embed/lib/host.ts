import type { EditorMessage, HostMessage } from './protocol.ts';

type Listener = (message: HostMessage) => void;

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: { opencompanyEditor?: { postMessage: (message: unknown) => void } };
    };
    opencompanyEditor?: { receive: Listener };
  }
}

export type Host = {
  post: (message: EditorMessage) => void;
  listen: (listener: Listener) => () => void;
};

export function connectHost(
  surroundings: Pick<Window, 'webkit' | 'opencompanyEditor'> = window,
): Host {
  const listeners = new Set<Listener>();
  surroundings.opencompanyEditor = {
    receive: (message) => {
      for (const listener of listeners) listener(message);
    },
  };
  return {
    post: (message) =>
      surroundings.webkit?.messageHandlers?.opencompanyEditor?.postMessage(message),
    listen: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
