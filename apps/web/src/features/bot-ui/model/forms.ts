import { useSyncExternalStore } from 'react';
import type { Ui } from '@opencompany/protocol/catalog';
import type { Outputs } from '@/shared/api';

export type BotForm = { botId: string; formId: string; title: string; ui: Ui };

type Outcome = Outputs['tools']['invoke'];

type Options = {
  form?: { title: string; ui: Ui };
  errors?: Record<string, string>;
};

let current: BotForm | null = null;
const listeners = new Set<() => void>();

function publish(next: BotForm | null) {
  current = next;
  for (const listener of listeners) listener();
}

export const closeBotForm = () => publish(null);

export const useBotForm = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );

export function replyOf(outcome: Outcome) {
  const content = outcome.result?.['content'];
  if (!Array.isArray(content)) return null;
  const text = content
    .flatMap((part) =>
      typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string'
        ? [part.text]
        : [],
    )
    .join('\n')
    .trim();
  return text ? { text, failed: outcome.result?.['isError'] === true } : null;
}

export const optionsOf = (outcome: Outcome): Options =>
  (outcome.result?._meta as { opencompany?: Options } | undefined)?.opencompany ?? {};

export function openFormFrom(botId: string, outcome: Outcome) {
  const form = optionsOf(outcome).form;
  if (!form) return false;
  publish({ botId, formId: outcome.callId, ...form });
  return true;
}
