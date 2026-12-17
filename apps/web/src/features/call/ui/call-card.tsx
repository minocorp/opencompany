import { useQuery } from '@tanstack/react-query';
import {
  HeadphonesIcon,
  MessageSquareIcon,
  PhoneIncomingIcon,
  PhoneMissedIcon,
  PhoneOutgoingIcon,
} from 'lucide-react';
import { useState } from 'react';
import { AvatarGroup, AvatarGroupCount } from '@opencompany/ui/components/avatar';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { cn } from '@opencompany/ui/lib/utils';
import {
  callDuration,
  callOutcome,
  callQuery,
  type CallOutcome,
  type CallParticipant,
} from '@/entities/call';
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
  messageCount: number;
};

const headlines: Record<CallOutcome, string> = {
  calling: 'Calling…',
  ringing: 'Incoming call',
  live: 'Call in progress',
  unanswered: 'No answer',
  missed: 'Missed call',
  ended: 'Call ended',
};

const icons: Record<CallOutcome, typeof HeadphonesIcon> = {
  calling: PhoneOutgoingIcon,
  ringing: PhoneIncomingIcon,
  live: HeadphonesIcon,
  unanswered: PhoneOutgoingIcon,
  missed: PhoneMissedIcon,
  ended: HeadphonesIcon,
};

const avatarsShown = 4;

function iconTone(live: boolean, outcome: CallOutcome) {
  if (live) return 'bg-success/15 text-success';
  if (outcome === 'missed') return 'bg-destructive/10 text-destructive';
  return 'bg-muted text-muted-foreground';
}

/** The call's message in the conversation: one card that follows the call from ringing to over. */
export function CallCard({
  call,
  channelId,
  starterId,
  viewerId,
  members,
  direct,
}: {
  call: CallSummary;
  channelId: string;
  starterId: string | null;
  viewerId: string;
  members: Map<string, Member>;
  direct: boolean;
}) {
  const session = useCallSession();
  const [chatOpen, setChatOpen] = useState(false);
  // Over once everyone has left, a few seconds before the server closes it.
  const live =
    call.endedAt === null && (call.presentIds.length > 0 || call.participantIds.length === 0);
  const outcome = callOutcome(
    { live, startedBy: starterId, joinedIds: call.participantIds, direct },
    viewerId,
  );
  const unheard = outcome === 'unanswered' || outcome === 'missed';
  const inside = session.callId === call.id;
  const shown = live ? call.presentIds : call.participantIds;
  const known = shown.flatMap((userId) => members.get(userId) ?? []);
  const hidden = shown.length - Math.min(known.length, avatarsShown);
  const Icon = icons[outcome];

  const detail = live
    ? `Started ${formatTime(call.startedAt)}`
    : unheard
      ? formatTime(call.startedAt)
      : `${callDuration(call.startedAt, call.endedAt)} · ${call.participantIds.length} ${
          call.participantIds.length === 1 ? 'person' : 'people'
        }`;

  return (
    <div
      className={cn(
        'my-1 flex max-w-md items-center gap-3 rounded-lg bg-muted/50 px-3 py-2.5',
        live && 'bg-success/8',
      )}
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-full',
          iconTone(live, outcome),
        )}
      >
        <Icon
          className={cn(
            'size-4',
            (outcome === 'calling' || outcome === 'ringing') && 'animate-pulse',
          )}
        />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{headlines[outcome]}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{detail}</p>
      </div>
      {shown.length > 0 && !unheard && (
        <AvatarGroup>
          {known.slice(0, avatarsShown).map((member) => (
            <MemberAvatar key={member.userId} member={member} size="sm" />
          ))}
          {hidden > 0 && <AvatarGroupCount className="h-6 min-w-6">+{hidden}</AvatarGroupCount>}
        </AvatarGroup>
      )}
      {!live && call.messageCount > 0 && (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Call chat, ${call.messageCount} ${call.messageCount === 1 ? 'message' : 'messages'}`}
          className="text-muted-foreground"
          onClick={() => setChatOpen(true)}
        >
          <MessageSquareIcon />
          {call.messageCount}
        </Button>
      )}
      {live && (
        <Button
          size="sm"
          variant={inside ? 'secondary' : 'success'}
          loading={session.connecting}
          onClick={() => void session.join(call.id)}
        >
          {inside ? 'Open' : 'Join'}
        </Button>
      )}
      {!live && unheard && (
        <Button
          size="sm"
          variant="outline"
          loading={session.connecting}
          onClick={() => void session.start(channelId)}
        >
          {outcome === 'missed' ? 'Call back' : 'Call again'}
        </Button>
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Call chat</DialogTitle>
        </DialogHeader>
        <CallChat callId={callId} people={people} className="h-96" readOnly />
      </DialogContent>
    </Dialog>
  );
}
