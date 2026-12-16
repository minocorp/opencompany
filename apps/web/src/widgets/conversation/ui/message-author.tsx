import type { ReactElement, ReactNode } from 'react';
import {
  BotBadge,
  MemberAvatar,
  MemberProfile,
  StatusEmoji,
  UserAvatar,
  type Member,
} from '@/entities/member';
import type { Message } from '@/entities/message';
import type { RowContext } from './message-row.tsx';

type AuthorProps = { message: Message; author: Member | undefined; context: RowContext };

function profile(
  author: Member | undefined,
  context: RowContext,
  trigger: ReactElement,
  children?: ReactNode,
) {
  return author ? (
    <MemberProfile
      workspace={context.workspace}
      member={author}
      viewerId={context.viewerId}
      trigger={trigger}
    >
      {children}
    </MemberProfile>
  ) : (
    children
  );
}

export function MessageAvatar({ message, author, context }: AuthorProps) {
  return message.webhook ? (
    <UserAvatar
      name={message.webhook.name}
      kind="bot"
      src={message.webhook.avatarUrl ?? undefined}
      className="size-8"
    />
  ) : (
    profile(
      author,
      context,
      <button
        type="button"
        aria-label={author ? `${author.name}’s profile` : 'Unknown member'}
        className="block cursor-pointer rounded-md transition-opacity hover:opacity-85"
      />,
      author ? (
        <MemberAvatar member={author} className="size-8" />
      ) : (
        <UserAvatar name="?" kind="human" className="size-8" />
      ),
    )
  );
}

export function MessageAuthor({ message, author, context }: AuthorProps) {
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      {message.webhook ? (
        <span className="truncate">{message.webhook.name}</span>
      ) : (
        profile(
          author,
          context,
          <button
            type="button"
            aria-label={author?.name}
            className="cursor-pointer truncate hover:underline"
          />,
          author?.name ?? 'Unknown',
        )
      )}
      {(message.webhook || author?.kind === 'bot') && <BotBadge />}
      {author && <StatusEmoji status={author.status} />}
    </span>
  );
}
