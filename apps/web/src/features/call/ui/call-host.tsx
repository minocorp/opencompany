import { useQuery } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useEffect, type ReactNode } from 'react';
import { callLinksQuery, callLinkUrl, callQuery } from '@/entities/call';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { copyText, isTypingTarget } from '@/shared/lib';
import { useCallSession } from '../model/call-session.tsx';
import { useCallees } from '../model/callees.ts';
import { useCallTitle } from '../model/call-title.ts';
import { CallBar } from './call-bar.tsx';
import { CallStage } from './call-stage.tsx';
import { IncomingCall } from './incoming-call.tsx';
import { JoinRequests } from './join-requests.tsx';
import { OutgoingCall } from './outgoing-call.tsx';

type Tools = (call: { id: string; workspaceId: string }) => ReactNode;

/**
 * Wraps the page with everything calls put around it: the open call over the page (the
 * sidebar stays, so you can move on and keep talking), the call bar on phones, and rings
 * and knocks wherever you are.
 */
export function CallHost({
  workspace,
  viewer,
  tools,
  children,
}: {
  workspace: Workspace;
  viewer: Viewer;
  tools?: Tools;
  children: ReactNode;
}) {
  const session = useCallSession();
  const { setExpanded } = session;
  const pathname = useLocation({ select: ({ pathname }) => pathname });

  // Going somewhere else from the sidebar shows that page, with the call kept in the bar.
  useEffect(() => setExpanded(false), [pathname, setExpanded]);

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col">
        {children}
        {session.callId && session.expanded && (
          <ExpandedCall
            callId={session.callId}
            workspace={workspace}
            viewer={viewer}
            tools={tools}
            onMinimize={() => setExpanded(false)}
          />
        )}
      </div>
      <CallBar workspace={workspace} viewer={viewer} mobile />
      {session.callId && (
        <InCall
          key={session.callId}
          callId={session.callId}
          workspace={workspace}
          viewer={viewer}
        />
      )}
      <IncomingCall workspace={workspace} viewer={viewer} />
    </>
  );
}

function InCall({
  callId,
  workspace,
  viewer,
}: {
  callId: string;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const { data: call } = useQuery(callQuery(callId));
  const callees = useCallees(call, call?.workspaceId ?? workspace.id, viewer.id);
  return (
    <>
      {callees.length > 0 && <OutgoingCall callId={callId} callees={callees} />}
      {call?.linkId && <JoinRequests callId={callId} />}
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
  const callees = useCallees(call, workspaceId, viewer.id);
  const link = links.find(({ id }) => id === call?.linkId);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !isTypingTarget(event.target))
        onMinimize();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onMinimize]);

  return (
    <div className="absolute inset-0 z-20">
      <CallStage
        callId={callId}
        title={title}
        member
        tools={tools?.({ id: callId, workspaceId })}
        callees={callees}
        onMinimize={onMinimize}
        onCopyLink={
          link ? () => void copyText(callLinkUrl(link.code), 'Invite link copied') : undefined
        }
      />
    </div>
  );
}
