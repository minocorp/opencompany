import { useCallback, useRef } from 'react';
import { client } from '@/shared/api';

const repeatAfter = 3000;

export function useTypingNotice(channelId: string, threadId: string | null) {
  const lastSent = useRef(0);
  return useCallback(() => {
    if (Date.now() - lastSent.current < repeatAfter) return;
    lastSent.current = Date.now();
    client.channels.typing({ channelId, ...(threadId && { threadId }) }).catch(() => {
      lastSent.current = 0;
    });
  }, [channelId, threadId]);
}
