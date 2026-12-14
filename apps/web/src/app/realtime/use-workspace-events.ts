import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { handleChannelEvent } from '@/entities/channel';
import { handleMemberEvent } from '@/entities/member';
import { handleMentionEvent } from '@/entities/mention';
import { handleMessageEvent } from '@/entities/message';
import type { EventHandler, WorkspaceEvent } from '@/shared/api';
import { follow } from './follow.ts';

const handlers: EventHandler[] = [
  handleMessageEvent,
  handleChannelEvent,
  handleMemberEvent,
  handleMentionEvent,
];

export function useWorkspaceEvents(workspaceId: string, viewerId: string, onLost: () => void) {
  const queryClient = useQueryClient();
  const lose = useEffectEvent(onLost);

  useEffect(() => {
    const controller = new AbortController();
    const context = { queryClient, viewerId, workspaceId };
    const onEvent = (event: WorkspaceEvent) => {
      for (const handle of handlers) handle(event, context);
      if (event.type === 'member.removed' && event.data.userId === viewerId) {
        controller.abort();
        lose();
      }
    };
    void follow({
      workspaceId,
      signal: controller.signal,
      onEvent,
      onResync: () => void queryClient.invalidateQueries(),
      onLost: () => lose(),
    });
    return () => controller.abort();
  }, [queryClient, viewerId, workspaceId]);
}
