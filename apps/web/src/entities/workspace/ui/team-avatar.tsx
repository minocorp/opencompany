import type { ComponentProps } from 'react';
import { Avatar, AvatarFallback } from '@opencompany/ui/components/avatar';

/** A team's mark: its gradient as a rounded square, like a workspace logo. */
export function TeamAvatar({
  team,
  size = 'xs',
  className,
}: {
  team: { id: string };
  size?: ComponentProps<typeof Avatar>['size'];
  className?: string;
}) {
  return (
    <Avatar size={size} shape="square" aria-hidden className={className}>
      <AvatarFallback seed={team.id} />
    </Avatar>
  );
}
