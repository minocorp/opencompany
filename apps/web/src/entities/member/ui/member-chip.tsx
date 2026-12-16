import { useMutation } from '@tanstack/react-query';
import { MessageSquareIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Popover, PopoverContent, PopoverTrigger } from '@opencompany/ui/components/popover';
import { cn } from '@opencompany/ui/lib/utils';
import { orpc, toastError } from '@/shared/api';
import { localTime } from '@/shared/lib';
import { chipClassName } from '@/shared/ui';
import { useMembers, type Member } from '../api/members.ts';
import { currentStatus, unknownPerson } from '../lib/profile.ts';
import { useOnline } from '../model/presence.ts';
import { BotBadge } from './bot-badge.tsx';
import { MemberAvatar } from './user-avatar.tsx';

const mentionClassName = cn(chipClassName, 'bg-info/10 text-info hover:bg-info/15');

type OpenChannel = (channelId: string) => void;

export function MemberChip({
  workspace,
  userId,
  viewerId,
  label,
  onOpen,
}: {
  workspace: { id: string; slug: string };
  userId: string;
  viewerId: string;
  label?: string | undefined;
  onOpen: OpenChannel;
}) {
  const members = useMembers(workspace.id);
  const member = members.byId.get(userId);
  const name = member?.name ?? label ?? unknownPerson;
  if (!member) return <span className={mentionClassName}>@{name}</span>;
  return (
    <MemberProfile
      workspace={workspace}
      member={member}
      viewerId={viewerId}
      onOpen={onOpen}
      trigger={<button type="button" aria-label={`@${name}`} className={mentionClassName} />}
    >
      @{name}
    </MemberProfile>
  );
}

export function MemberProfile({
  workspace,
  member,
  viewerId,
  onOpen,
  trigger,
  children,
}: {
  workspace: { id: string; slug: string };
  member: Member;
  viewerId: string;
  onOpen: OpenChannel;
  trigger: ReactElement;
  children?: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <ProfileCard workspace={workspace} member={member} viewerId={viewerId} onOpen={onOpen} />
      </PopoverContent>
    </Popover>
  );
}

function ProfileCard({
  workspace,
  member,
  viewerId,
  onOpen,
}: {
  workspace: { id: string; slug: string };
  member: Member;
  viewerId: string;
  onOpen: OpenChannel;
}) {
  const online = useOnline(workspace.id).has(member.userId);
  const status = currentStatus(member.status);
  const clock = member.timeZone ? localTime(member.timeZone) : null;
  const openDirect = useMutation(
    orpc.channels.openDirect.mutationOptions({
      onSuccess: (channel) => onOpen(channel.id),
      onError: toastError,
    }),
  );
  return (
    <div className="grid gap-3 p-3">
      <div className="flex items-center gap-3">
        <MemberAvatar member={member} online={online} className="size-12" />
        <div className="grid min-w-0 gap-0.5">
          <p className="flex items-center gap-1.5 font-semibold">
            <span className="truncate">{member.name}</span>
            {member.kind === 'bot' && <BotBadge />}
          </p>
          <p className="text-xs text-muted-foreground">
            {online ? 'Active now' : 'Away'}
            {member.role !== 'member' && ` · ${member.role === 'owner' ? 'Owner' : 'Admin'}`}
          </p>
        </div>
      </div>
      {status && (
        <p className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1.5 text-sm">
          {status.emoji && <span>{status.emoji}</span>}
          <span className="truncate">{status.text}</span>
        </p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {clock && (
          <>
            <dt className="text-muted-foreground">Local time</dt>
            <dd>
              {clock.time}
              {clock.difference && (
                <span className="text-muted-foreground"> · {clock.difference}</span>
              )}
            </dd>
          </>
        )}
        {member.email && (
          <>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="truncate">{member.email}</dd>
          </>
        )}
      </dl>
      {member.userId !== viewerId && (
        <Button
          size="sm"
          variant="outline"
          disabled={openDirect.isPending}
          onClick={() => openDirect.mutate({ workspaceId: workspace.id, userIds: [member.userId] })}
        >
          <MessageSquareIcon /> Message
        </Button>
      )}
    </div>
  );
}
