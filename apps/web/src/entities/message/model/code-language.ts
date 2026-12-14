import { useSyncExternalStore } from 'react';
import type { Attachment } from '../api/messages.ts';
import { languageOf } from '../lib/files.ts';

const chosen = new Map<string, string>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useCodeLanguage(file: Attachment) {
  const picked = useSyncExternalStore(subscribe, () => chosen.get(file.id));
  const choose = (language: string) => {
    chosen.set(file.id, language);
    for (const listener of listeners) listener();
  };
  return [picked ?? languageOf(file), choose] as const;
}
