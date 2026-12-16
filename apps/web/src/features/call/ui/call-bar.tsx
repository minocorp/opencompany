import { useQuery } from '@tanstack/react-query';
import { Maximize2Icon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { Spinner } from '@opencompany/ui/components/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { callQuery } from '@/entities/call';
import { UserAvatar } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useCallSession } from '../model/call-session.tsx';
import { useCallTitle } from '../model/call-title.ts';
import { CallControls } from './call-controls.tsx';

export function CallBar({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const session = useCallSession();
  if (session.connecting && !session.callId)
    return (
      <div className="flex items-center gap-2 rounded-lg bg-background px-2.5 py-2 text-xs text-muted-foreground">
        <Spinner className="size-3.5" /> Connecting…
      </div>
    );
  if (!session.callId) return null;
  return <ConnectedBar callId={session.callId} workspace={workspace} viewer={viewer} />;
}

function ConnectedBar({
  callId,
  workspace,
  viewer,
}: {
  callId: string;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const session = useCallSession();
  const { data: call } = useQuery(callQuery(callId));
  const title = useCallTitle(call, call?.workspaceId ?? workspace.id, viewer.id);
  const present = (call?.participants ?? []).filter(({ present }) => present);

  return (
    <section
      aria-label="Current call"
      className="grid gap-2 rounded-lg bg-background p-2 shadow-popover"
    >
      <div className="flex items-center gap-2">
        <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
        <button
          type="button"
          className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm font-medium hover:underline"
          onClick={() => session.setExpanded(true)}
        >
          {title}
        </button>
        <div className="flex -space-x-1.5">
          {present.slice(0, 3).map((person) => (
            <UserAvatar
              key={person.userId}
              name={person.name}
              seed={person.userId}
              kind="human"
              src={person.avatarUrl ?? undefined}
              className="size-5 ring-2 ring-background"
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
