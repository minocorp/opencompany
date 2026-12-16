import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { handleCallEvent } from '@/entities/call';
import { handleChannelEvent, noteTyping } from '@/entities/channel';
import { handleCycleEvent } from '@/entities/cycle';
import { handleDocumentEvent } from '@/entities/document';
import { handleInboxEvent } from '@/entities/inbox';
import { handleFavoriteEvent } from '@/entities/favorite';
import { handleIssueEvent } from '@/entities/issue';
import { handleMemberEvent, setOnline } from '@/entities/member';
import { applyStream, handleMessageEvent } from '@/entities/message';
import { handleProjectEvent } from '@/entities/project';
import { handleRunEvent } from '@/entities/run';
import { handleWorkspaceEvent } from '@/entities/workspace';
import type { EventHandler, WorkspaceEvent, WorkspaceSignal } from '@/shared/api';
import { follow } from './follow.ts';

const handlers: EventHandler[] = [
  handleMessageEvent,
  handleChannelEvent,
  handleMemberEvent,
  handleInboxEvent,
  handleIssueEvent,
  handleProjectEvent,
  handleCycleEvent,
  handleCallEvent,
  handleDocumentEvent,
  handleFavoriteEvent,
  handleRunEvent,
  handleWorkspaceEvent,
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
      switch (signal.type) {
        case 'presence':
          setOnline(workspaceId, signal.data.online);
          break;
        case 'stream':
          applyStream(queryClient, signal.data);
          break;
        case 'typing':
          noteTyping(
            signal.data.channelId,
            signal.data.threadId,
            signal.data.userId,
            signal.data.status,
          );
          break;
        default:
          signal satisfies never;
      }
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
