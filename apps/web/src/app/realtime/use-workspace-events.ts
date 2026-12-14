import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { handleChannelEvent, noteTyping } from '@/entities/channel';
import { handleDocumentEvent } from '@/entities/document';
import { handleIssueEvent } from '@/entities/issue';
import { handleMemberEvent, setOnline } from '@/entities/member';
import { handleMentionEvent } from '@/entities/mention';
import { handleMessageEvent } from '@/entities/message';
import type { EventHandler, WorkspaceEvent, WorkspaceSignal } from '@/shared/api';
import { follow } from './follow.ts';

const handlers: EventHandler[] = [
  handleMessageEvent,
  handleChannelEvent,
  handleMemberEvent,
  handleMentionEvent,
  handleIssueEvent,
  handleDocumentEvent,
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
    const onSignal = (signal: WorkspaceSignal) => {
      if (signal.type === 'presence') setOnline(workspaceId, signal.data.online);
      else noteTyping(signal.data.channelId, signal.data.threadId, signal.data.userId);
    };
    void follow({
      workspaceId,
      signal: controller.signal,
      onEvent,
      onSignal,
      onResync: () => void queryClient.invalidateQueries(),
      onLost: () => lose(),
    });
    return () => controller.abort();
  }, [queryClient, viewerId, workspaceId]);
}
