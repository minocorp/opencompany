import { avatarGradient } from '@opencompany/ui/components/avatar';
import { cn } from '@opencompany/ui/lib/utils';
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
    return (
      <img src={src} alt="" className={cn('shrink-0 rounded-[28%] object-cover', className)} />
    );
  return (
    <span
      aria-hidden
      className={cn('shrink-0 rounded-[28%]', className)}
      style={{ backgroundImage: avatarGradient(workspace.id) }}
    />
  );
}
