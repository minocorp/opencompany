import type { ReactElement, ReactNode } from 'react';
import { useOpenChannel } from '@/entities/channel';
import {
  BotBadge,
  MemberAvatar,
  MemberProfile,
  StatusEmoji,
  unknownBot,
  unknownPerson,
  UserAvatar,
  type Member,
} from '@/entities/member';
import type { Message } from '@/entities/message';

/**
 * Who wrote something: a webhook, a member, or nobody we know (`missing` says what to show
 * then). The same pair serves messages and the private rows only the viewer sees.
 */
type AuthorProps = {
  webhook: Message['webhook'];
  author: Member | undefined;
  workspace: { id: string; slug: string };
  viewerId: string;
  missing?: 'human' | 'bot';
};

function profile(
  { author, workspace, viewerId }: AuthorProps,
  onOpen: (channelId: string) => void,
  trigger: ReactElement,
  children: ReactNode,
) {
  return author ? (
    <MemberProfile
      workspace={workspace}
      member={author}
      viewerId={viewerId}
      onOpen={onOpen}
      trigger={trigger}
    >
      {children}
    </MemberProfile>
  ) : (
    children
  );
}

export function MessageAvatar(props: AuthorProps) {
  const { webhook, author, missing = 'human' } = props;
  const openChannel = useOpenChannel(props.workspace.slug);
  if (webhook)
    return <UserAvatar name={webhook.name} kind="bot" src={webhook.avatarUrl ?? undefined} />;
  return profile(
    props,
    (channelId) => void openChannel(channelId),
    <button
      type="button"
      aria-label={author ? `${author.name}’s profile` : 'Unknown member'}
      className="block cursor-pointer rounded-md transition-opacity hover:opacity-85"
    />,
    author ? <MemberAvatar member={author} /> : <UserAvatar name="?" kind={missing} />,
  );
}

export function MessageAuthor(props: AuthorProps) {
  const { webhook, author, missing = 'human' } = props;
  const openChannel = useOpenChannel(props.workspace.slug);
  const bot = Boolean(webhook) || (author ? author.kind === 'bot' : missing === 'bot');
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      {webhook ? (
        <span className="truncate">{webhook.name}</span>
      ) : (
        profile(
          props,
          (channelId) => void openChannel(channelId),
          <button
            type="button"
            aria-label={author?.name}
            className="cursor-pointer truncate hover:underline"
          />,
          author?.name ?? (missing === 'bot' ? unknownBot : unknownPerson),
        )
      )}
      {bot && <BotBadge />}
      {author && <StatusEmoji status={author.status} />}
    </span>
  );
}
