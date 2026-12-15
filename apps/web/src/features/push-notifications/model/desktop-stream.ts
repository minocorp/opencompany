import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { client, errorCode } from '@/shared/api';
import { desktop } from '@/shared/lib';
import { pushState } from './push.ts';
import { queryKey } from './use-push.ts';

const signedOut = new Set(['UNAUTHORIZED', 'FORBIDDEN']);

/** In the desktop app, shows what browsers would get as push, while notifications are on. */
export function useDesktopNotifications() {
  const { data: state } = useQuery({ queryKey, queryFn: pushState, enabled: !!desktop?.notify });

  useEffect(() => {
    const notify = desktop?.notify;
    if (!notify || state !== 'on') return;
    const controller = new AbortController();
    const { signal } = controller;
    let connectionId: string | undefined;
    let away = false;
    const report = () => {
      if (connectionId)
        void client.notifications.setAway({ connectionId, away }).catch(() => undefined);
    };
    const stopAway = desktop?.onAway?.((now) => {
      away = now;
      report();
    });

    void (async () => {
      let attempt = 0;
      while (!signal.aborted) {
        try {
          const stream = await client.notifications.stream(undefined, { signal });
          for await (const item of stream) {
            if (item.type === 'connected') {
              connectionId = item.data.connectionId;
              attempt = 0;
              if (away) report();
            } else notify(item.data);
          }
        } catch (error) {
          if (signal.aborted || signedOut.has(errorCode(error) ?? '')) return;
        }
        connectionId = undefined;
        await wait(Math.min(30_000, 1000 * 2 ** attempt++), signal);
      }
    })();

    return () => {
      controller.abort();
      stopAway?.();
    };
  }, [state]);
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
