import { useQuery } from '@tanstack/react-query';
import { HeadphonesIcon, MessageSquareIcon, PhoneMissedIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { cn } from '@opencompany/ui/lib/utils';
import { callDuration, callQuery, type CallParticipant } from '@/entities/call';
import { MemberAvatar, type Member } from '@/entities/member';
import { formatTime } from '@/shared/lib';
import { useCallSession } from '../model/call-session.tsx';
import { CallChat } from './call-chat.tsx';

export type CallSummary = {
  id: string;
  startedAt: Date;
  endedAt: Date | null;
  participantIds: string[];
  presentIds: string[];
};

export function CallCard({
  call,
  starterId,
  viewerId,
  members,
  direct,
}: {
  call: CallSummary;
  starterId: string | null;
  viewerId: string;
  members: Map<string, Member>;
  direct: boolean;
}) {
  const session = useCallSession();
  const [chatOpen, setChatOpen] = useState(false);
  const live = call.endedAt === null;
  const inside = session.callId === call.id;
  const missed = !live && direct && call.participantIds.length <= 1;
  const shown = live ? call.presentIds : call.participantIds;
  const known = shown.flatMap((userId) => members.get(userId) ?? []);
  const others = shown.length - known.length;

  const headline = live
    ? 'Call in progress'
    : missed
      ? starterId === viewerId
        ? 'No answer'
        : 'Missed call'
      : 'Call ended';
  const detail = live
    ? `Started ${formatTime(call.startedAt)}`
    : missed
      ? formatTime(call.startedAt)
      : `${callDuration(call.startedAt, call.endedAt)} · ${call.participantIds.length} ${
          call.participantIds.length === 1 ? 'person' : 'people'
        }`;

  return (
    <div
      className={cn(
        'my-1 flex max-w-md items-center gap-3 rounded-lg border px-3 py-2.5',
        live && 'border-emerald-500/40 bg-emerald-500/5',
      )}
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-full',
          live
            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            : missed
              ? 'bg-destructive/10 text-destructive'
              : 'bg-muted text-muted-foreground',
        )}
      >
        {missed ? <PhoneMissedIcon className="size-4" /> : <HeadphonesIcon className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{headline}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{detail}</p>
      </div>
      {shown.length > 0 && !missed && (
        <div className="flex items-center -space-x-1.5">
          {known.slice(0, 4).map((member) => (
            <MemberAvatar
              key={member.userId}
              member={member}
              className="size-6 text-[0.625rem] ring-2 ring-background"
            />
          ))}
          {known.length > 4 || others > 0 ? (
            <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-muted px-1 text-[0.625rem] font-medium ring-2 ring-background">
              +{Math.max(known.length - 4, 0) + others}
            </span>
          ) : null}
        </div>
      )}
      {live ? (
        <Button
          size="sm"
          className={cn(!inside && 'bg-emerald-600 text-white hover:bg-emerald-600/90')}
          variant={inside ? 'secondary' : 'default'}
          disabled={session.connecting}
          onClick={() => (inside ? session.setExpanded(true) : void session.join(call.id))}
        >
          {inside ? 'Open' : 'Join'}
        </Button>
      ) : (
        !missed && (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Call chat"
            className="text-muted-foreground"
            onClick={() => setChatOpen(true)}
          >
            <MessageSquareIcon />
          </Button>
        )
      )}
      {chatOpen && <CallChatDialog callId={call.id} onClose={() => setChatOpen(false)} />}
    </div>
  );
}

function CallChatDialog({ callId, onClose }: { callId: string; onClose: () => void }) {
  const { data: call } = useQuery(callQuery(callId));
  const people = new Map<string, CallParticipant>(
    (call?.participants ?? []).map((person) => [person.userId, person]),
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[min(32rem,80vh)] flex-col gap-0 p-0">
        <DialogHeader className="border-b px-4 py-3">
          <DialogTitle>Call chat</DialogTitle>
        </DialogHeader>
        <CallChat callId={callId} people={people} readOnly />
      </DialogContent>
    </Dialog>
  );
}
