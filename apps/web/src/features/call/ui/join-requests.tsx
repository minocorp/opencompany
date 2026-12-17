import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { joinRequestsQuery } from '@/entities/call';
import { UserAvatar } from '@/entities/member';
import { orpc, toastError } from '@/shared/api';
import { playKnock } from '../lib/ring.ts';

/** Guests knocking on a link call, over whatever you're looking at, with a chime for each new one. */
export function JoinRequests({ callId }: { callId: string }) {
  const { data: requests } = useQuery(joinRequestsQuery(callId));
  const decide = useMutation(orpc.calls.decide.mutationOptions({ onError: toastError }));
  const heard = useRef(new Set<string>());

  useEffect(() => {
    const fresh = (requests ?? []).filter(({ id }) => !heard.current.has(id));
    for (const { id } of fresh) heard.current.add(id);
    if (fresh.length > 0) playKnock();
  }, [requests]);

  if (!requests?.length) return null;
  return (
    <ul
      aria-label="Asking to join"
      aria-live="polite"
      className="fixed top-4 right-4 z-50 grid w-80 max-w-[calc(100vw-2rem)] grid-cols-[minmax(0,1fr)] gap-1.5"
    >
      {requests.map((request) => (
        <li
          key={request.id}
          className="flex items-center gap-2 rounded-lg bg-popover px-2.5 py-2 text-sm shadow-popover animate-in fade-in-0 slide-in-from-top-2"
        >
          <UserAvatar name={request.name} kind="human" className="size-6" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">{request.name}</span>
            <span className="text-muted-foreground"> wants to join</span>
          </span>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => decide.mutate({ requestId: request.id, admit: false })}
          >
            Deny
          </Button>
          <Button size="xs" onClick={() => decide.mutate({ requestId: request.id, admit: true })}>
            Admit
          </Button>
        </li>
      ))}
    </ul>
  );
}
