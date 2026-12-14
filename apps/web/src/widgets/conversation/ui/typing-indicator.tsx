import { useTyping, type Typing } from '@/entities/channel';

function describe(typing: readonly Typing[], nameOf: (userId: string) => string) {
  const working = typing.find(({ status }) => status);
  if (working) return `${nameOf(working.userId)} · ${working.status}`;
  const names = typing.map(({ userId }) => nameOf(userId));
  if (names.length === 0) return '';
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return 'Several people are typing…';
}

export function TypingIndicator({
  channelId,
  threadId,
  nameOf,
}: {
  channelId: string;
  threadId: string | null;
  nameOf: (userId: string) => string;
}) {
  const typing = useTyping(channelId, threadId);
  return (
    <p aria-live="polite" className="h-5 truncate px-1 text-xs leading-5 text-muted-foreground">
      {describe(typing, nameOf)}
    </p>
  );
}
