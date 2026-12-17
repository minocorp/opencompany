import { ChevronRightIcon } from 'lucide-react';
import { AvatarGroup } from '@opencompany/ui/components/avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { MemberAvatar, type Member } from '@/entities/member';
import type { Message } from '@/entities/message';
import { formatRelative, formatTimestamp } from '@/shared/lib';

export function ThreadSummary({
  message,
  members,
  onOpen,
}: {
  message: Message;
  members: Map<string, Member>;
  onOpen: () => void;
}) {
  const repliers = message.replierIds.flatMap((id) => members.get(id) ?? []);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group/thread mt-1 -ml-1 flex w-full max-w-md cursor-pointer items-center gap-2 rounded-md p-1 text-left text-xs transition-colors hover:bg-muted/60"
    >
      <AvatarGroup>
        {repliers.map((member) => (
          <MemberAvatar key={member.userId} member={member} size="xs" />
        ))}
      </AvatarGroup>
      <span className="font-semibold text-primary">
        {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
      </span>
      {message.lastReplyAt && (
        <Tooltip>
          <TooltipTrigger render={<span className="text-muted-foreground" />}>
            <span className="group-hover/thread:hidden">
              Last reply {formatRelative(message.lastReplyAt)}
            </span>
            <span className="hidden group-hover/thread:inline">View thread</span>
          </TooltipTrigger>
          <TooltipContent>{formatTimestamp(message.lastReplyAt)}</TooltipContent>
        </Tooltip>
      )}
      <ChevronRightIcon className="ml-auto size-4 text-muted-foreground opacity-0 transition-opacity group-hover/thread:opacity-100" />
    </button>
  );
}
