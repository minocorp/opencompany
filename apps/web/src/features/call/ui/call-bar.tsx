import { useSpeakingParticipants } from '@livekit/components-react';
import { useQuery } from '@tanstack/react-query';
import { Maximize2Icon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { useSidebar } from '@opencompany/ui/components/sidebar';
import { Spinner } from '@opencompany/ui/components/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { callQuery } from '@/entities/call';
import { UserAvatar } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useCallSession } from '../model/call-session.tsx';
import { useCallees } from '../model/callees.ts';
import { useCallTitle } from '../model/call-title.ts';
import { CallControls } from './call-controls.tsx';
import { Elapsed } from './elapsed.tsx';

/**
 * The call you're in, kept in reach while you work. It sits in the sidebar, and on phones,
 * where the sidebar folds away, at the bottom of the screen (`mobile`).
 */
export function CallBar({
  workspace,
  viewer,
  mobile = false,
}: {
  workspace: Workspace;
  viewer: Viewer;
  mobile?: boolean;
}) {
  const session = useCallSession();
  const { isMobile } = useSidebar();
  if (isMobile !== mobile || (mobile && session.expanded)) return null;
  if (session.connecting && !session.callId)
    return (
      <div
        className={cn(
          'flex items-center gap-2 rounded-lg bg-background px-2.5 py-2 text-xs text-muted-foreground',
          mobile && 'm-2 shadow-popover',
        )}
      >
        <Spinner className="size-3.5" /> Connecting…
      </div>
    );
  if (!session.callId) return null;
  return (
    <ConnectedBar
      callId={session.callId}
      workspace={workspace}
      viewer={viewer}
      className={cn(mobile && 'm-2')}
    />
  );
}

function ConnectedBar({
  callId,
  workspace,
  viewer,
  className,
}: {
  callId: string;
  workspace: Workspace;
  viewer: Viewer;
  className: string;
}) {
  const session = useCallSession();
  const { data: call } = useQuery(callQuery(callId));
  const workspaceId = call?.workspaceId ?? workspace.id;
  const title = useCallTitle(call, workspaceId, viewer.id);
  const callees = useCallees(call, workspaceId, viewer.id);
  const speaking = new Set(useSpeakingParticipants().map(({ identity }) => identity));
  const present = (call?.participants ?? []).filter(({ present }) => present);
  const calling = callees.length > 0;

  return (
    <section
      aria-label="Current call"
      className={cn('grid gap-2 rounded-lg bg-background p-2 shadow-popover', className)}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn('size-2 shrink-0 rounded-full bg-success', calling && 'animate-pulse')}
          aria-hidden
        />
        <button
          type="button"
          className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm font-medium hover:underline"
          onClick={() => session.setExpanded(true)}
        >
          {title}
        </button>
        {calling ? (
          <span className="shrink-0 text-xs text-muted-foreground">Calling…</span>
        ) : (
          call && <Elapsed since={call.startedAt} />
        )}
        <div className="flex -space-x-1.5">
          {present.slice(0, 3).map((person) => (
            <UserAvatar
              key={person.userId}
              name={person.name}
              seed={person.userId}
              kind={person.bot ? 'bot' : 'human'}
              src={person.avatarUrl ?? undefined}
              className={cn(
                'size-5 ring-2 ring-background transition-[box-shadow]',
                speaking.has(person.userId) && 'ring-success',
              )}
            />
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between">
        <CallControls />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Open call"
                className="text-muted-foreground"
                onClick={() => session.setExpanded(true)}
              />
            }
          >
            <Maximize2Icon />
          </TooltipTrigger>
          <TooltipContent>Open call</TooltipContent>
        </Tooltip>
      </div>
    </section>
  );
}
