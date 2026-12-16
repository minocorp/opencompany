import type { Ui } from '@opencompany/protocol/catalog';
import type { Outputs } from '@/shared/api';
import { createStore } from '@/shared/lib';

type BotForm = { botId: string; formId: string; title: string; ui: Ui };

type Outcome = Outputs['tools']['invoke'];

type Options = {
  form?: { title: string; ui: Ui };
  errors?: Record<string, string>;
};

const form = createStore<BotForm | null>(null);

export const closeBotForm = () => form.set(null);

export const useBotForm = form.useValue;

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
  const opened = optionsOf(outcome).form;
  if (!opened) return false;
  form.set({ botId, formId: outcome.callId, ...opened });
  return true;
}
