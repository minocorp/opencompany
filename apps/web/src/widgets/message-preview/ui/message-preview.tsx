import type { ReactNode } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import { BotBadge, MemberAvatar, StatusEmoji, UserAvatar, type Member } from '@/entities/member';
import { MessageAttachments, MessageBody, MessageView, type Message } from '@/entities/message';

export function MessagePreview({
  message,
  place,
  members,
  unread = false,
  onOpen,
}: {
  message: Message;
  place: ReactNode;
  members: Map<string, Member>;
  unread?: boolean;
  onOpen: () => void;
}) {
  const author = message.authorId ? members.get(message.authorId) : undefined;
  const nameOf = (userId: string) => members.get(userId)?.name ?? 'Unknown';
  return (
    <article
      className={cn(
        'relative',
        unread &&
          'before:absolute before:top-1/2 before:left-1.5 before:size-1.5 before:-translate-y-1/2 before:rounded-full before:bg-info',
      )}
    >
      <button
        type="button"
        className="px-4 pt-4 text-left text-xs text-muted-foreground after:absolute after:inset-0 after:z-10 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        onClick={onOpen}
      >
        {place}
      </button>
      <MessageView
        message={message}
        avatar={
          message.webhook ? (
            <UserAvatar
              name={message.webhook.name}
              kind="bot"
              src={message.webhook.avatarUrl ?? undefined}
              className="size-8"
            />
          ) : author ? (
            <MemberAvatar member={author} className="size-8" />
          ) : (
            <UserAvatar name="?" kind="human" className="size-8" />
          )
        }
        author={
          <span className="inline-flex items-center gap-1">
            {message.webhook?.name ?? author?.name ?? 'Unknown'}
            {(message.webhook || author?.kind === 'bot') && <BotBadge />}
            {author && <StatusEmoji status={author.status} />}
          </span>
        }
        body={
          <>
            {message.body && (
              <MessageBody
                body={message.body}
                mention={(userId) => (
                  <span className="font-medium text-primary">@{nameOf(userId)}</span>
                )}
              />
            )}
            <MessageAttachments attachments={message.attachments} />
          </>
        }
      />
    </article>
  );
}
