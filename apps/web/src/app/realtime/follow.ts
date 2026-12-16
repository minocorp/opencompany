import { client, errorCode, type WorkspaceEvent, type WorkspaceSignal } from '@/shared/api';
import { backoff, wait } from '@/shared/lib';

const lost = new Set(['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND']);

type Options = {
  workspaceId: string;
  signal: AbortSignal;
  onEvent: (event: WorkspaceEvent) => void;
  onSignal: (signal: WorkspaceSignal) => void;
  onResync: () => void;
  onLost: () => void;
};

export async function follow({
  workspaceId,
  signal,
  onEvent,
  onSignal,
  onResync,
  onLost,
}: Options) {
  let cursor: number | undefined;
  let attempt = 0;
  while (!signal.aborted) {
    try {
      const stream = await client.events.subscribe({ workspaceId, after: cursor }, { signal });
      // With no cursor, refetch once the server is following (its first item), so nothing falls between.
      let fresh = cursor === undefined;
      attempt = 0;
      for await (const item of stream) {
        if (fresh) {
          fresh = false;
          onResync();
        }
        if (!('seq' in item)) {
          onSignal(item);
          continue;
        }
        cursor = item.seq;
        onEvent(item);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (lost.has(errorCode(error) ?? '')) {
        onLost();
        return;
      }
    }
    await wait(backoff(attempt++), signal);
  }
}
