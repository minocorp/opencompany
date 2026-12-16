import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PhoneIcon, PhoneOffIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { activeCallsQuery, callQuery, onCallSignal, type Call } from '@/entities/call';
import { channelsQuery } from '@/entities/channel';
import { MemberAvatar, nameLookup, unknownPerson, useMembers } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { orpc } from '@/shared/api';
import { startRinging } from '../lib/ring.ts';
import { useCallSession } from '../model/call-session.tsx';
import { useCallTitle } from '../model/call-title.ts';

const ringFor = 30_000;

export function IncomingCall({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const queryClient = useQueryClient();
  const session = useCallSession();
  const members = useMembers(workspace.id);
  const [ringing, setRinging] = useState<Call | null>(null);

  useEffect(() => {
    const ringIfDirect = async (callId: string) => {
      const call = await queryClient.fetchQuery(callQuery(callId));
      const channels = await queryClient.ensureQueryData(channelsQuery(workspace.id));
      const channel = channels.find(({ id }) => id === call.channelId);
      if (channel?.kind === 'direct' && session.callId !== call.id) setRinging(call);
    };
    return onCallSignal((signal) => {
      if (signal.type === 'declined') {
        if (signal.userId === viewer.id || signal.callId !== session.callId) return;
        toast(`${nameLookup(members.byId)(signal.userId)} declined the call`);
        return;
      }
      if (signal.actorId === viewer.id) return;
      ringIfDirect(signal.callId).catch(() => undefined);
    });
  }, [queryClient, workspace.id, viewer.id, session.callId, members]);

  if (!ringing) return null;
  return (
    <Ringing
      key={ringing.id}
      call={ringing}
      workspace={workspace}
      viewer={viewer}
      onDone={() => setRinging(null)}
    />
  );
}

function Ringing({
  call,
  workspace,
  viewer,
  onDone,
}: {
  call: Call;
  workspace: Workspace;
  viewer: Viewer;
  onDone: () => void;
}) {
  const session = useCallSession();
  const members = useMembers(workspace.id);
  const caller = call.startedBy ? members.byId.get(call.startedBy) : undefined;
  const title = useCallTitle(call, call.workspaceId, viewer.id);
  const { data: active } = useQuery(activeCallsQuery(workspace.id));
  const decline = useMutation(orpc.calls.decline.mutationOptions());
  const stillOn = active === undefined || active.some(({ id }) => id === call.id);

  const done = useEffectEvent(onDone);

  useEffect(() => startRinging(), []);
  useEffect(() => {
    const timer = setTimeout(done, ringFor);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!stillOn || session.callId === call.id) done();
  }, [stillOn, session.callId, call.id]);

  return (
    <div
      role="alertdialog"
      aria-label={`${caller?.name ?? unknownPerson} is calling`}
      className="fixed right-4 bottom-4 z-50 flex w-80 items-center gap-3 rounded-xl bg-popover p-3 shadow-dialog animate-in fade-in-0 slide-in-from-bottom-2"
    >
      {caller && <MemberAvatar member={caller} className="size-10" />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{caller?.name ?? unknownPerson} is calling</p>
        <p className="truncate text-xs text-muted-foreground">{title}</p>
      </div>
      <Button
        size="icon"
        variant="destructive"
        className="rounded-full"
        aria-label="Decline"
        onClick={() => {
          decline.mutate({ callId: call.id });
          onDone();
        }}
      >
        <PhoneOffIcon />
      </Button>
      <Button
        size="icon"
        variant="success"
        className="rounded-full"
        aria-label="Join"
        onClick={() => {
          onDone();
          void session.join(call.id).then(() => session.setExpanded(true));
        }}
      >
        <PhoneIcon />
      </Button>
    </div>
  );
}
