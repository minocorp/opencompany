import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { SendHorizonalIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Textarea } from '@opencompany/ui/components/textarea';
import { cn } from '@opencompany/ui/lib/utils';
import { callMessagesQuery, type CallParticipant } from '@/entities/call';
import { unknownPerson, UserAvatar } from '@/entities/member';
import { orpc, toastError, type Outputs } from '@/shared/api';
import { formatTime } from '@/shared/lib';
import { Loading, LoadError } from '@/shared/ui';

type CallMessage = Outputs['calls']['messages'][number];

function Messages({
  query,
  people,
  readOnly,
}: {
  query: UseQueryResult<CallMessage[]>;
  people: Map<string, CallParticipant>;
  readOnly: boolean;
}) {
  if (query.isPending) return <Loading className="py-6" />;
  if (query.isLoadingError)
    return <LoadError className="py-6" onRetry={() => void query.refetch()} />;
  const messages = query.data ?? [];
  if (messages.length === 0)
    return (
      <p className="pt-6 text-center text-xs text-muted-foreground">
        {readOnly ? 'Nobody wrote in this call.' : 'Messages here stay with the call.'}
      </p>
    );
  return (
    <ol className="grid gap-3">
      {messages.map((message) => {
        const author = message.authorId ? people.get(message.authorId) : undefined;
        return (
          <li key={message.id} className="flex gap-3">
            <UserAvatar
              name={author?.name ?? unknownPerson}
              seed={message.authorId ?? undefined}
              kind={author?.bot ? 'bot' : 'human'}
              src={author?.avatarUrl ?? undefined}
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-1.5 text-sm">
                <span className="truncate font-medium">{author?.name ?? unknownPerson}</span>
                <time
                  dateTime={message.createdAt.toISOString()}
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {formatTime(message.createdAt)}
                </time>
              </p>
              <p className="text-md break-words whitespace-pre-wrap">{message.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function CallChat({
  callId,
  people,
  readOnly = false,
  className,
}: {
  callId: string;
  people: Map<string, CallParticipant>;
  readOnly?: boolean;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const query = useQuery(callMessagesQuery(callId));
  const [draft, setDraft] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  // Follow new messages only while you're at the bottom, so reading history isn't interrupted.
  const atBottom = useRef(true);
  const send = useMutation(
    orpc.calls.send.mutationOptions({
      onSuccess: (message) => {
        queryClient.setQueryData(callMessagesQuery(callId).queryKey, (current = []) => [
          ...current.filter(({ id }) => id !== message.id),
          message,
        ]);
      },
      onError: toastError,
    }),
  );

  const count = query.data?.length;
  useEffect(() => {
    const list = scroller.current;
    if (list && atBottom.current) list.scrollTop = list.scrollHeight;
  }, [count]);

  const submit = () => {
    const body = draft.trim();
    if (!body || send.isPending) return;
    atBottom.current = true;
    // The draft stays until the message is sent, so a failure doesn't lose it.
    send.mutate(
      { callId, body },
      { onSuccess: () => setDraft((current) => (current === draft ? '' : current)) },
    );
  };

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col gap-2', className)}>
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={({ currentTarget }) => {
          atBottom.current =
            currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 48;
        }}
      >
        <Messages query={query} people={people} readOnly={readOnly} />
      </div>
      {!readOnly && (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Textarea
            aria-label="Message the call"
            placeholder="Message the call"
            rows={1}
            maxLength={4000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            className="max-h-32 min-h-8 flex-1 resize-none"
          />
          <Button
            type="submit"
            size="icon"
            variant="ghost"
            aria-label="Send"
            loading={send.isPending}
            disabled={!draft.trim()}
          >
            <SendHorizonalIcon />
          </Button>
        </form>
      )}
    </div>
  );
}
