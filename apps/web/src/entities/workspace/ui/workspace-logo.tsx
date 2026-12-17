import type { ComponentProps } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@opencompany/ui/components/avatar';
import type { Workspace } from '../api/workspaces.ts';
import { logoUrl } from '../lib/address.ts';

/** The workspace's logo as a rounded square, or its gradient when there is none or it fails. */
export function WorkspaceLogo({
  workspace,
  size,
  className,
}: {
  workspace: Pick<Workspace, 'id' | 'name' | 'logoId'>;
  size?: ComponentProps<typeof Avatar>['size'];
  className?: string;
}) {
  const src = logoUrl(workspace);
  return (
    <Avatar size={size} shape="square" className={className}>
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback seed={workspace.id} />
    </Avatar>
  );
}
