import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { Channel } from '@/entities/channel';
import { orpc } from '@/shared/api';

export function useMarkRead(
  channel: Channel | undefined,
  newestId: string | undefined,
  visible: boolean,
) {
  const { mutate } = useMutation(orpc.channels.markRead.mutationOptions());
  const marked = useRef<string | null>(null);

  useEffect(() => {
    if (!channel?.joined || !newestId || !visible) return;
    const read = channel.lastReadMessageId;
    if ((read && read >= newestId) || (marked.current && marked.current >= newestId)) return;

    const mark = () => {
      if (document.visibilityState !== 'visible') return;
      marked.current = newestId;
      mutate({ channelId: channel.id, messageId: newestId });
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [channel?.id, channel?.joined, channel?.lastReadMessageId, newestId, visible, mutate]);
}
