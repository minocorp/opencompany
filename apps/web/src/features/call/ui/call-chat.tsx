import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SendHorizonalIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { callMessagesQuery, type CallParticipant } from '@/entities/call';
import { UserAvatar } from '@/entities/member';
import { errorMessage, orpc } from '@/shared/api';
import { formatTime } from '@/shared/lib';

export function CallChat({
  callId,
  people,
  readOnly = false,
}: {
  callId: string;
  people: Map<string, CallParticipant>;
  readOnly?: boolean;
}) {
  const queryClient = useQueryClient();
  const { data: messages = [] } = useQuery(callMessagesQuery(callId));
  const [draft, setDraft] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const send = useMutation(
    orpc.calls.send.mutationOptions({
      onSuccess: (message) => {
        queryClient.setQueryData(callMessagesQuery(callId).queryKey, (current = []) => [
          ...current.filter(({ id }) => id !== message.id),
          message,
        ]);
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const submit = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    send.mutate({ callId, body });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {messages.length === 0 ? (
          <p className="pt-6 text-center text-xs text-muted-foreground">
            {readOnly ? 'Nobody wrote in this call.' : 'Messages here stay with the call.'}
          </p>
        ) : (
          <ol className="grid gap-3">
            {messages.map((message) => {
              const author = message.authorId ? people.get(message.authorId) : undefined;
              return (
                <li key={message.id} className="flex gap-2">
                  <UserAvatar
                    name={author?.name ?? '?'}
                    kind="human"
                    src={author?.avatarUrl ?? undefined}
                    className="mt-0.5 size-6 text-[0.625rem]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline gap-1.5 text-xs">
                      <span className="truncate font-medium">{author?.name ?? 'Someone'}</span>
                      <time className="shrink-0 text-muted-foreground">
                        {formatTime(message.createdAt)}
                      </time>
                    </p>
                    <p className="text-sm break-words whitespace-pre-wrap">{message.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <div ref={end} />
      </div>
      {!readOnly && (
        <form
          className="flex items-end gap-1 border-t p-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <textarea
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
            className="field-sizing-content max-h-32 min-h-8 flex-1 resize-none rounded-md bg-muted/60 px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
          />
          <Button
            type="submit"
            size="icon-sm"
            variant="ghost"
            aria-label="Send"
            disabled={!draft.trim()}
          >
            <SendHorizonalIcon />
          </Button>
        </form>
      )}
    </div>
  );
}
