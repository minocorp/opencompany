import { cn } from '@opencompany/ui/lib/utils';
import type { ProjectStatus } from '../api/projects.ts';
import { statusOf } from '../lib/status.ts';

const filled: Record<ProjectStatus, number> = {
  planned: 0,
  started: 0.5,
  paused: 0.5,
  completed: 1,
  canceled: 0,
};

export function ProjectIcon({ status, className }: { status: ProjectStatus; className?: string }) {
  const { color } = statusOf(status);
  const share = filled[status];
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      className={cn('size-4 shrink-0', className)}
      style={{ color }}
    >
      <path
        d="M8 1.5 13.6 4.75v6.5L8 14.5 2.4 11.25v-6.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeDasharray={status === 'planned' ? '2 2' : undefined}
      />
      {share > 0 && (
        <path
          d={share === 1 ? 'M8 4.5 10.9 6.15v3.7L8 11.5 5.1 9.85v-3.7Z' : 'M8 4.5v7L5.1 9.85v-3.7Z'}
          fill="currentColor"
        />
      )}
      {status === 'canceled' && (
        <path d="m6 6 4 4m0-4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      )}
    </svg>
  );
}
