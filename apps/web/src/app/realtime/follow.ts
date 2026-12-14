import { client, errorCode, type WorkspaceEvent } from '@/shared/api';

const lost = new Set(['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND']);

type Options = {
  workspaceId: string;
  signal: AbortSignal;
  onEvent: (event: WorkspaceEvent) => void;
  onResync: () => void;
  onLost: () => void;
};

export async function follow({ workspaceId, signal, onEvent, onResync, onLost }: Options) {
  let cursor: number | undefined;
  let attempt = 0;
  while (!signal.aborted) {
    try {
      const stream = await client.events.subscribe({ workspaceId, after: cursor }, { signal });
      if (cursor === undefined) onResync();
      attempt = 0;
      for await (const event of stream) {
        cursor = event.seq;
        onEvent(event);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (lost.has(errorCode(error) ?? '')) {
        onLost();
        return;
      }
    }
    await wait(Math.min(30_000, 1000 * 2 ** attempt++), signal);
  }
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
