import type { ReactNode } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import {
  BotBadge,
  MemberAvatar,
  nameLookup,
  StatusEmoji,
  unknownPerson,
  UserAvatar,
  type Member,
} from '@/entities/member';
import { MessageAttachments, MessageBody, MessageView, type Message } from '@/entities/message';

function PreviewAvatar({ message, author }: { message: Message; author: Member | undefined }) {
  if (message.webhook)
    return (
      <UserAvatar
        name={message.webhook.name}
        kind="bot"
        src={message.webhook.avatarUrl ?? undefined}
      />
    );
  return author ? <MemberAvatar member={author} /> : <UserAvatar name="?" kind="human" />;
}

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
  const nameOf = nameLookup(members);
  return (
    <article
      className={cn(
        'relative hover:bg-muted/40',
        unread &&
          'before:absolute before:top-1/2 before:left-1.5 before:size-1.5 before:-translate-y-1/2 before:rounded-full before:bg-info',
      )}
    >
      <button
        type="button"
        className="px-4 pt-4 text-left text-xs text-muted-foreground after:absolute after:inset-0 after:z-10"
        onClick={onOpen}
      >
        {place}
      </button>
      <div inert>
        <MessageView
          message={message}
          avatar={<PreviewAvatar message={message} author={author} />}
          author={
            <span className="inline-flex max-w-full items-center gap-1">
              <span className="truncate">
                {message.webhook?.name ?? author?.name ?? unknownPerson}
              </span>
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
      </div>
    </article>
  );
}
