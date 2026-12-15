import { BotIcon } from 'lucide-react';
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from '@opencompany/ui/components/avatar';
import { cn } from '@opencompany/ui/lib/utils';
import type { Member } from '../api/members.ts';
import { avatarUrl } from '../lib/profile.ts';

export function UserAvatar({
  name,
  kind,
  seed,
  src,
  online,
  className,
}: {
  name: string;
  kind: 'human' | 'bot';
  seed?: string | undefined;
  src?: string | undefined;
  online?: boolean;
  className?: string;
}) {
  const bot = kind === 'bot';
  return (
    <Avatar className={cn(bot && 'rounded-[28%]', className)}>
      {src && <AvatarImage src={src} alt="" />}
      {bot ? (
        <AvatarFallback className="text-foreground/70">
          <BotIcon />
        </AvatarFallback>
      ) : (
        <AvatarFallback seed={seed ?? name} />
      )}
      {online && <AvatarBadge role="img" aria-label="Online" className="bg-status-done" />}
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
      seed={member.userId}
      src={avatarUrl(member.userId, member.avatarId)}
      {...(online !== undefined && { online })}
      {...(className !== undefined && { className })}
    />
  );
}
