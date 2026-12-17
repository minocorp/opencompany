import type { ComponentProps } from 'react';
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from '@opencompany/ui/components/avatar';
import type { Member } from '../api/members.ts';
import { avatarUrl } from '../lib/profile.ts';

type AvatarSize = ComponentProps<typeof Avatar>['size'];

/** A person as a circle, a bot as a rounded square. Use `size`, not a size class. */
export function UserAvatar({
  name,
  kind,
  seed,
  src,
  online,
  size,
  className,
}: {
  name: string;
  kind: 'human' | 'bot';
  seed?: string | undefined;
  src?: string | undefined;
  online?: boolean;
  size?: AvatarSize;
  className?: string;
}) {
  return (
    <Avatar size={size} shape={kind === 'bot' ? 'square' : 'circle'} className={className}>
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback seed={seed ?? name} />
      {online && <AvatarBadge role="img" aria-label="Online" className="bg-status-done" />}
    </Avatar>
  );
}

export function MemberAvatar({
  member,
  online,
  size,
  className,
}: {
  member: Pick<Member, 'userId' | 'name' | 'kind' | 'avatarId'>;
  online?: boolean;
  size?: AvatarSize;
  className?: string;
}) {
  return (
    <UserAvatar
      name={member.name}
      kind={member.kind}
      seed={member.userId}
      src={avatarUrl(member.userId, member.avatarId)}
      size={size}
      {...(online !== undefined && { online })}
      {...(className !== undefined && { className })}
    />
  );
}
