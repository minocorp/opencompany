import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { currentStatus, type Status } from '../lib/profile.ts';

export function StatusEmoji({ status }: { status: Status | null }) {
  const current = currentStatus(status);
  if (!current) return null;
  const label = current.text || 'Status';
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span role="img" aria-label={label} className="cursor-default text-sm leading-none" />
        }
      >
        {current.emoji ?? '💬'}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
