import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { joinRequestsQuery } from '@/entities/call';
import { UserAvatar } from '@/entities/member';
import { errorMessage, orpc } from '@/shared/api';

export function JoinRequests({ callId }: { callId: string }) {
  const { data: requests = [] } = useQuery(joinRequestsQuery(callId));
  const decide = useMutation(
    orpc.calls.decide.mutationOptions({ onError: (error) => toast.error(errorMessage(error)) }),
  );
  if (requests.length === 0) return null;
  return (
    <ul aria-label="Asking to join" className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      {requests.map((request) => (
        <li
          key={request.id}
          className="flex items-center gap-2 rounded-lg border bg-popover px-2.5 py-2 text-sm shadow-sm"
        >
          <UserAvatar name={request.name} kind="human" className="size-6 text-[0.625rem]" />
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
