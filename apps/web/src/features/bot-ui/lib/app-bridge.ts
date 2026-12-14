export const appsProtocolVersion = '2026-01-26';

type Id = string | number;

type Incoming =
  | { jsonrpc: '2.0'; id: Id; method: string; params?: Record<string, unknown> }
  | { jsonrpc: '2.0'; method: string; params?: Record<string, unknown> };

export class AppError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

export const methodNotFound = (method: string) =>
  new AppError(-32601, `${method} is not supported here`);

export type AppHandlers = {
  request(method: string, params: Record<string, unknown>): Promise<unknown>;
  notify(method: string, params: Record<string, unknown>): void;
};

function isIncoming(data: unknown): data is Incoming {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { jsonrpc?: unknown }).jsonrpc === '2.0' &&
    typeof (data as { method?: unknown }).method === 'string'
  );
}

export function connectApp(frame: HTMLIFrameElement, handlers: AppHandlers) {
  const post = (message: Record<string, unknown>) =>
    frame.contentWindow?.postMessage({ jsonrpc: '2.0', ...message }, '*');

  const listener = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || !isIncoming(event.data)) return;
    const message = event.data;
    const params = message.params ?? {};
    if (!('id' in message)) {
      handlers.notify(message.method, params);
      return;
    }
    handlers.request(message.method, params).then(
      (result) => post({ id: message.id, result: result ?? {} }),
      (error: unknown) =>
        post({
          id: message.id,
          error:
            error instanceof AppError
              ? { code: error.code, message: error.message }
              : { code: -32000, message: error instanceof Error ? error.message : 'Failed' },
        }),
    );
  };
  window.addEventListener('message', listener);
  return {
    notify: (method: string, params: Record<string, unknown>) => post({ method, params }),
    disconnect: () => window.removeEventListener('message', listener),
  };
}

const styleVariables: Record<string, string> = {
  '--color-background-primary': '--background',
  '--color-background-secondary': '--muted',
  '--color-text-primary': '--foreground',
  '--color-text-secondary': '--muted-foreground',
  '--color-border-primary': '--border',
  '--color-ring-primary': '--ring',
  '--border-radius-md': '--radius',
};

export function hostContext() {
  const root = document.documentElement;
  const computed = getComputedStyle(root);
  const variables = Object.fromEntries(
    Object.entries(styleVariables).map(([name, ours]) => [
      name,
      computed.getPropertyValue(ours).trim(),
    ]),
  );
  return {
    theme: root.classList.contains('dark') ? 'dark' : 'light',
    displayMode: 'inline',
    availableDisplayModes: ['inline'],
    locale: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: 'web',
    styles: { variables: { ...variables, '--font-sans': computed.fontFamily } },
  };
}
