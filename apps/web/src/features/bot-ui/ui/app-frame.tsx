import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { Skeleton } from '@opencompany/ui/components/skeleton';
import { client, errorMessage, orpc } from '@/shared/api';
import {
  AppError,
  appsProtocolVersion,
  connectApp,
  hostContext,
  methodNotFound,
} from '../lib/app-bridge.ts';
import { appDocument } from '../lib/app-document.ts';

type Json = Record<string, unknown>;

export type AppSource = { messageId: string } | { home: true };

const initialHeight = 120;

function useLatest<Value>(value: Value) {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  return latest;
}

export function AppFrame({
  botId,
  resourceUri,
  source,
  toolInput,
  toolResult,
  title,
  maxHeight = 640,
}: {
  botId: string;
  resourceUri: string;
  source: AppSource;
  toolInput: Json | null;
  toolResult: Json | null;
  title: string;
  maxHeight?: number;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(initialHeight);
  const [link, setLink] = useState<{ url: string; settle: (opened: boolean) => void } | null>(null);
  const { data: resource, error } = useQuery(
    orpc.bots.resource.queryOptions({
      input: { botId, uri: resourceUri },
      staleTime: Number.POSITIVE_INFINITY,
    }),
  );
  const latest = useLatest({ toolInput, toolResult, source, botId });

  useEffect(() => {
    const element = frame.current;
    if (!element || !resource) return;
    let ready = false;
    const sendState = () => {
      const { toolInput: input, toolResult: result } = latest.current;
      if (input) bridge.notify('ui/notifications/tool-input', { arguments: input });
      if (result) bridge.notify('ui/notifications/tool-result', result);
    };
    const bridge = connectApp(element, {
      async request(method, params) {
        switch (method) {
          case 'ui/initialize':
            return {
              protocolVersion: appsProtocolVersion,
              hostInfo: { name: 'opencompany', version: '1' },
              hostCapabilities: { openLinks: {}, serverTools: {} },
              hostContext: hostContext(),
            };
          case 'ping':
            return {};
          case 'tools/call': {
            const name = typeof params['name'] === 'string' ? params['name'] : '';
            const outcome = await client.tools.invoke({
              botId: latest.current.botId,
              tool: name,
              surface: 'app',
              arguments: (params['arguments'] ?? {}) as Record<string, never>,
              context: latest.current.source,
            });
            if (outcome.status === 'offline') throw new AppError(-32000, 'The bot is offline');
            if (outcome.status === 'expired') throw new AppError(-32000, 'The bot did not respond');
            if (outcome.status === 'deferred')
              return {
                content: [{ type: 'text', text: 'The bot is working on it' }],
              };
            return outcome.result ?? {};
          }
          case 'ui/open-link': {
            const url = typeof params['url'] === 'string' ? params['url'] : '';
            if (!/^https?:\/\//.test(url)) throw new AppError(-32602, 'Only web links open');
            const opened = await new Promise<boolean>((settle) => setLink({ url, settle }));
            if (!opened) throw new AppError(-32000, 'The person did not open the link');
            return {};
          }
          default:
            throw methodNotFound(method);
        }
      },
      notify(method, params) {
        if (method === 'ui/notifications/initialized') {
          ready = true;
          sendState();
        }
        if (method === 'ui/notifications/size-changed' && typeof params['height'] === 'number')
          setHeight(Math.min(Math.max(params['height'], 40), maxHeight));
      },
    });
    const themes = new MutationObserver(() => {
      if (ready) bridge.notify('ui/notifications/host-context-changed', hostContext());
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      themes.disconnect();
      bridge.disconnect();
    };
  }, [resource, latest, maxHeight]);

  if (error) return <p className="text-sm text-muted-foreground">{errorMessage(error)}</p>;
  if (!resource) return <Skeleton className="h-28 w-full max-w-xl" />;
  return (
    <>
      <iframe
        ref={frame}
        title={title}
        sandbox="allow-scripts allow-forms"
        srcDoc={appDocument(resource.text, resource.csp)}
        referrerPolicy="no-referrer"
        className="w-full max-w-2xl rounded-lg border bg-background"
        style={{ height }}
      />
      <ConfirmDialog
        open={link !== null}
        onOpenChange={(open) => {
          if (!open) {
            link?.settle(false);
            setLink(null);
          }
        }}
        title="Open this link?"
        description={link?.url}
        confirm="Open"
        tone="default"
        onConfirm={() => {
          if (link) {
            window.open(link.url, '_blank', 'noopener,noreferrer');
            link.settle(true);
          }
          setLink(null);
        }}
      />
    </>
  );
}
