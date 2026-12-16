import { useQuery } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { callLinksQuery, callLinkUrl, callQuery } from '@/entities/call';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { copyText, isTypingTarget } from '@/shared/lib';
import { useCallSession } from '../model/call-session.tsx';
import { useCallTitle } from '../model/call-title.ts';
import { CallStage } from './call-stage.tsx';
import { IncomingCall } from './incoming-call.tsx';

type Tools = (call: { id: string; workspaceId: string }) => ReactNode;

export function CallHost({
  workspace,
  viewer,
  tools,
}: {
  workspace: Workspace;
  viewer: Viewer;
  tools?: Tools;
}) {
  const session = useCallSession();
  return (
    <>
      {session.callId && session.expanded && (
        <ExpandedCall
          callId={session.callId}
          workspace={workspace}
          viewer={viewer}
          tools={tools}
          onMinimize={() => session.setExpanded(false)}
        />
      )}
      <IncomingCall workspace={workspace} viewer={viewer} />
    </>
  );
}

function ExpandedCall({
  callId,
  workspace,
  viewer,
  tools,
  onMinimize,
}: {
  callId: string;
  workspace: Workspace;
  viewer: Viewer;
  tools: Tools | undefined;
  onMinimize: () => void;
}) {
  const { data: call } = useQuery(callQuery(callId));
  const workspaceId = call?.workspaceId ?? workspace.id;
  const { data: links = [] } = useQuery({
    ...callLinksQuery(workspaceId),
    enabled: Boolean(call?.linkId),
  });
  const title = useCallTitle(call, workspaceId, viewer.id);
  const link = links.find(({ id }) => id === call?.linkId);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isTypingTarget(event.target)) onMinimize();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onMinimize]);

  return (
    <div className="fixed inset-0 z-50">
      <CallStage
        callId={callId}
        title={title}
        member
        tools={tools?.({ id: callId, workspaceId })}
        onMinimize={onMinimize}
        onCopyLink={
          link ? () => void copyText(callLinkUrl(link.code), 'Invite link copied') : undefined
        }
      />
    </div>
  );
}
