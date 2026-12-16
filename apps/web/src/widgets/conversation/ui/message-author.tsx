import type { ReactElement, ReactNode } from 'react';
import { useOpenChannel } from '@/entities/channel';
import {
  BotBadge,
  MemberAvatar,
  MemberProfile,
  StatusEmoji,
  unknownPerson,
  UserAvatar,
  type Member,
} from '@/entities/member';
import type { Message } from '@/entities/message';
import type { RowContext } from './message-row.tsx';

type AuthorProps = { message: Message; author: Member | undefined; context: RowContext };

function profile(
  author: Member | undefined,
  context: RowContext,
  onOpen: (channelId: string) => void,
  trigger: ReactElement,
  children?: ReactNode,
) {
  return author ? (
    <MemberProfile
      workspace={context.workspace}
      member={author}
      viewerId={context.viewerId}
      onOpen={onOpen}
      trigger={trigger}
    >
      {children}
    </MemberProfile>
  ) : (
    children
  );
}

export function MessageAvatar({ message, author, context }: AuthorProps) {
  const openChannel = useOpenChannel(context.workspace.slug);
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
      (channelId) => void openChannel(channelId),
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
  const openChannel = useOpenChannel(context.workspace.slug);
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      {message.webhook ? (
        <span className="truncate">{message.webhook.name}</span>
      ) : (
        profile(
          author,
          context,
          (channelId) => void openChannel(channelId),
          <button
            type="button"
            aria-label={author?.name}
            className="cursor-pointer truncate hover:underline"
          />,
          author?.name ?? unknownPerson,
        )
      )}
      {(message.webhook || author?.kind === 'bot') && <BotBadge />}
      {author && <StatusEmoji status={author.status} />}
    </span>
  );
}
