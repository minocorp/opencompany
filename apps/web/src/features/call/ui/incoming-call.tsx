import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PhoneIcon, PhoneOffIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { activeCallsQuery, callQuery, onCallSignal, type Call } from '@/entities/call';
import { channelsQuery } from '@/entities/channel';
import { MemberAvatar, unknownPerson, UserAvatar, useMembers } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { orpc } from '@/shared/api';
import { modifierKey } from '@/shared/lib';
import { ringFor, startRinging } from '../lib/ring.ts';
import { useCallSession } from '../model/call-session.tsx';
import { useCallTitle } from '../model/call-title.ts';
import { IconButton } from '@opencompany/ui/components/icon-button';

export function IncomingCall({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const queryClient = useQueryClient();
  const session = useCallSession();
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
        // Declined on another of your devices.
        if (signal.userId === viewer.id)
          setRinging((call) => (call?.id === signal.callId ? null : call));
        return;
      }
      if (signal.actorId === viewer.id) return;
      ringIfDirect(signal.callId).catch(() => undefined);
    });
  }, [queryClient, workspace.id, viewer.id, session.callId]);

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
  const callerName = caller?.name ?? unknownPerson;
  const title = useCallTitle(call, call.workspaceId, viewer.id);
  const { data: active } = useQuery(activeCallsQuery(workspace.id));
  const decline = useMutation(orpc.calls.decline.mutationOptions());
  const current = active?.find(({ id }) => id === call.id);
  // Over when the call ends, the caller hangs up, or you picked up somewhere else.
  const over =
    active !== undefined &&
    (!current ||
      (current.participants.length > 0 && !current.participants.some(({ present }) => present)) ||
      current.participants.some(({ userId }) => userId === viewer.id));

  const answer = () => {
    onDone();
    void session.join(call.id, { expand: true });
  };
  const reject = () => {
    decline.mutate({ callId: call.id });
    onDone();
  };
  const done = useEffectEvent(onDone);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) answer();
    else if (event.key === 'Escape') reject();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });

  useEffect(() => startRinging('incoming'), []);
  useEffect(() => {
    const timer = setTimeout(done, ringFor);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (over || session.callId === call.id) done();
  }, [over, session.callId, call.id]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    // While it rings, these two keys answer it even from the message box: caught first, and
    // kept from the page, so Escape doesn't also close or cancel what you were in.
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, []);

  return (
    <div
      role="alert"
      className="fixed top-4 left-1/2 z-50 flex w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl bg-popover p-3 shadow-dialog animate-in fade-in-0 slide-in-from-top-2"
    >
      {caller ? (
        <MemberAvatar member={caller} size="lg" />
      ) : (
        <UserAvatar name={callerName} kind="human" size="lg" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{callerName} is calling</p>
        {title !== callerName && <p className="truncate text-xs text-muted-foreground">{title}</p>}
      </div>
      <IconButton
        label="Decline"
        tooltip="Decline (Esc)"
        size="icon"
        variant="destructive"
        className="rounded-full"
        onClick={reject}
      >
        <PhoneOffIcon />
      </IconButton>
      <IconButton
        label="Join"
        tooltip={`Join (${modifierKey}↵)`}
        size="icon"
        variant="success"
        className="rounded-full"
        onClick={answer}
      >
        <PhoneIcon />
      </IconButton>
    </div>
  );
}
