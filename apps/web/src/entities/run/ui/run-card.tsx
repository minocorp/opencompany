import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, CircleAlertIcon, SquareIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import { errorMessage, orpc } from '@/shared/api';
import type { Run } from '../api/runs.ts';

const revealAfter = 3000;

function useRevealed(run: Run) {
  const [revealed, setRevealed] = useState(false);
  const startedAt = run.startedAt.getTime();
  useEffect(() => {
    const due = Math.max(0, startedAt + revealAfter - Date.now());
    const timer = window.setTimeout(() => setRevealed(true), due);
    return () => window.clearTimeout(timer);
  }, [startedAt]);
  return revealed || run.visible || Boolean(run.title) || run.steps.length > 0;
}

function describe(run: Run) {
  if (run.cancelRequestedAt) return 'Stopping…';
  if (run.status === 'waiting') return 'Waiting for an answer';
  return run.title ?? 'Working…';
}

export function RunCard({
  run,
  botName,
  canStop,
}: {
  run: Run;
  botName: string;
  canStop: boolean;
}) {
  const queryClient = useQueryClient();
  const cancel = useMutation(
    orpc.runs.cancel.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.runs.key() }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  if (!useRevealed(run)) return null;
  const current = run.steps.at(-1);
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
    >
      <Spinner className="mt-0.5 size-3.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate">
          <span className="font-medium">{botName}</span>{' '}
          <span className="text-muted-foreground">{describe(run)}</span>
        </p>
        {run.steps.length > 0 && (
          <ol className="mt-1 grid gap-0.5 text-xs text-muted-foreground">
            {run.steps.slice(-3).map((step) => (
              <li
                key={step.id}
                className={cn('flex items-center gap-1.5', step === current && 'text-foreground')}
              >
                {step.status === 'done' ? (
                  <CheckIcon className="size-3" />
                ) : step.status === 'failed' ? (
                  <CircleAlertIcon className="size-3 text-destructive" />
                ) : (
                  <Spinner className="size-3" />
                )}
                <span className="truncate">{step.label}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {canStop && !run.cancelRequestedAt && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 gap-1"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate({ runId: run.id })}
        >
          <SquareIcon className="size-3" />
          Stop
        </Button>
      )}
    </div>
  );
}
