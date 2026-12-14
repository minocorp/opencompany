import { BotIcon } from 'lucide-react';
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from '@opencompany/ui/components/avatar';
import { cn } from '@opencompany/ui/lib/utils';
import { initials } from '@/shared/lib';
import type { Member } from '../api/members.ts';
import { avatarUrl } from '../lib/profile.ts';

export function UserAvatar({
  name,
  kind,
  src,
  online,
  className,
}: {
  name: string;
  kind: 'human' | 'bot';
  src?: string | undefined;
  online?: boolean;
  className?: string;
}) {
  return (
    <Avatar className={cn('overflow-visible rounded-md after:rounded-md', className)}>
      {src && <AvatarImage src={src} alt="" className="rounded-md" />}
      <AvatarFallback className="rounded-md text-xs font-medium">
        {kind === 'bot' ? <BotIcon className="size-4" /> : initials(name)}
      </AvatarFallback>
      {online && (
        <AvatarBadge
          aria-label="Online"
          className="-right-0.5 -bottom-0.5 size-[30%] min-h-2 min-w-2 bg-emerald-500"
        />
      )}
    </Avatar>
  );
}

export function MemberAvatar({
  member,
  online,
  className,
}: {
  member: Pick<Member, 'userId' | 'name' | 'kind' | 'avatarId'>;
  online?: boolean;
  className?: string;
}) {
  return (
    <UserAvatar
      name={member.name}
      kind={member.kind}
      src={avatarUrl(member.userId, member.avatarId)}
      {...(online !== undefined && { online })}
      {...(className !== undefined && { className })}
    />
  );
}
