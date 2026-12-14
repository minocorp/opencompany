import { cn } from '@opencompany/ui/lib/utils';
import { initials } from '@/shared/lib';
import type { Workspace } from '../api/workspaces.ts';
import { logoUrl } from '../lib/address.ts';

export function WorkspaceLogo({
  workspace,
  className,
}: {
  workspace: Pick<Workspace, 'id' | 'name' | 'logoId'>;
  className?: string;
}) {
  const src = logoUrl(workspace);
  if (src)
    return <img src={src} alt="" className={cn('shrink-0 rounded-md object-cover', className)} />;
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground',
        className,
      )}
    >
      {initials(workspace.name).slice(0, 1)}
    </span>
  );
}
