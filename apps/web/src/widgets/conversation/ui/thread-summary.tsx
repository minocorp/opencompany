import { ChevronRightIcon } from 'lucide-react';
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
      className="group/thread mt-1 -ml-1 flex w-full max-w-md cursor-pointer items-center gap-2 rounded-md border border-transparent p-1 text-left text-xs transition-colors hover:border-border hover:bg-background"
    >
      <span className="flex -space-x-1">
        {repliers.map((member) => (
          <MemberAvatar
            key={member.userId}
            member={member}
            className="size-5 rounded-sm text-[0.5rem] ring-2 ring-background"
          />
        ))}
      </span>
      <span className="font-semibold text-primary">
        {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
      </span>
      {message.lastReplyAt && (
        <span className="text-muted-foreground" title={formatTimestamp(message.lastReplyAt)}>
          <span className="group-hover/thread:hidden">
            Last reply {formatRelative(message.lastReplyAt)}
          </span>
          <span className="hidden group-hover/thread:inline">View thread</span>
        </span>
      )}
      <ChevronRightIcon className="ml-auto size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover/thread:opacity-100" />
    </button>
  );
}
