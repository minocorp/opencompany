import { JSONUIProvider, Renderer } from '@json-render/react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { components, linkAction, type Ui } from '@opencompany/protocol/catalog';
import { client, errorMessage } from '@/shared/api';
import { prepare, readToolAction } from '../lib/prepare.ts';
import { closeBotForm, openFormFrom, optionsOf, useBotForm } from '../model/forms.ts';
import { fallback, registry, SurroundingsContext } from './components.tsx';

type Source = { messageId: string } | { formId: string };

type Handler = (params: Record<string, unknown>) => Promise<void>;

export function isRenderable(ui: Ui) {
  return Object.values(ui.spec.elements).every((element) => element.type in components);
}

function openLink(url: unknown) {
  if (typeof url !== 'string') return;
  const parsed = URL.parse(url);
  if (parsed?.protocol === 'https:') window.open(parsed.href, '_blank', 'noopener,noreferrer');
}

export function BotUi({
  ui,
  botId,
  workspaceId,
  source,
  markdown,
  onSubmitted,
}: {
  ui: Ui;
  botId: string;
  workspaceId: string;
  source: Source;
  markdown: (text: string) => ReactNode;
  onSubmitted?: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const spec = useMemo(() => prepare(ui.spec), [ui.spec]);
  const latest = useRef({ botId, source, onSubmitted });
  useLayoutEffect(() => {
    latest.current = { botId, source, onSubmitted };
  });

  const handlers = useMemo(
    () =>
      new Proxy({} as Record<string, Handler>, {
        get: (_target, name): Handler | undefined => {
          if (name === linkAction) return async (params) => openLink(params.url);
          const action = typeof name === 'string' ? readToolAction(name) : null;
          if (!action) return undefined;
          return async (params) => {
            const current = latest.current;
            try {
              const outcome = await client.tools.invoke({
                botId: current.botId,
                tool: action.tool,
                surface: 'ui',
                arguments: params as Record<string, never>,
                context: { ...current.source, elementId: action.elementKey },
              });
              const options = optionsOf(outcome);
              setErrors(options.errors ?? {});
              if (outcome.status === 'offline') return void toast.error('The bot is offline');
              if (outcome.status === 'expired') return void toast.error('The bot didn’t respond');
              if (options.errors) return;
              if (outcome.result?.isError) toast.error('The bot could not do that');
              if (!openFormFrom(current.botId, outcome)) current.onSubmitted?.();
            } catch (error) {
              toast.error(errorMessage(error));
            }
          };
        },
      }),
    [],
  );

  return (
    <SurroundingsContext value={{ workspaceId, markdown, errors }}>
      <JSONUIProvider registry={registry} handlers={handlers} initialState={spec.state ?? {}}>
        <Renderer spec={spec} registry={registry} fallback={fallback} />
      </JSONUIProvider>
    </SurroundingsContext>
  );
}

export function BotFormHost({
  workspaceId,
  markdown,
}: {
  workspaceId: string;
  markdown: (text: string) => ReactNode;
}) {
  const form = useBotForm();
  return (
    <Dialog open={form !== null} onOpenChange={(open) => !open && closeBotForm()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {form && (
          <>
            <DialogHeader>
              <DialogTitle>{form.title}</DialogTitle>
            </DialogHeader>
            <BotUi
              key={form.formId}
              ui={form.ui}
              botId={form.botId}
              workspaceId={workspaceId}
              source={{ formId: form.formId }}
              markdown={markdown}
              onSubmitted={closeBotForm}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
