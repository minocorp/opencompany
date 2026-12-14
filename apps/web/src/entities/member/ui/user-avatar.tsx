import { BotIcon } from 'lucide-react';
import { Avatar, AvatarFallback } from '@opencompany/ui/components/avatar';
import { cn } from '@opencompany/ui/lib/utils';
import { initials } from '@/shared/lib';

export function UserAvatar({
  name,
  kind,
  className,
}: {
  name: string;
  kind: 'human' | 'bot';
  className?: string;
}) {
  return (
    <Avatar className={cn('rounded-md', className)}>
      <AvatarFallback className="rounded-md text-xs font-medium">
        {kind === 'bot' ? <BotIcon className="size-4" /> : initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
