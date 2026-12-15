import { UserRoundIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import { OptionPicker, propertyButton } from '@/shared/ui';
import { useMembers } from '../api/members.ts';
import { MemberAvatar } from './user-avatar.tsx';

export function MemberPicker({
  workspaceId,
  value,
  onChange,
  emptyLabel,
  placeholder,
  variant = 'field',
}: {
  workspaceId: string;
  value: string | null;
  onChange: (userId: string | null) => void;
  emptyLabel: string;
  placeholder: string;
  variant?: 'field' | 'icon';
}) {
  const members = useMembers(workspaceId);
  const member = value ? members.byId.get(value) : undefined;
  const label = member?.name ?? emptyLabel;
  const icon = member ? (
    <MemberAvatar member={member} className="size-4" />
  ) : (
    <UserRoundIcon className="size-4 text-muted-foreground" />
  );
  return (
    <OptionPicker<string | null>
      placeholder={placeholder}
      trigger={
        variant === 'icon' ? (
          <Button
            variant="ghost"
            size="icon-sm"
            className="-m-1.5"
            aria-label={label}
            title={label}
          >
            {icon}
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className={propertyButton}>
            {icon}
            <span className={cn('truncate', !member && 'text-muted-foreground')}>{label}</span>
          </Button>
        )
      }
      options={[
        {
          value: null,
          label: emptyLabel,
          icon: <UserRoundIcon className="size-4 text-muted-foreground" />,
        },
        ...members.list.map((option) => ({
          value: option.userId,
          label: option.name,
          keywords: [option.name, option.kind],
          icon: <MemberAvatar member={option} className="size-4" />,
        })),
      ]}
      selected={(userId) => userId === value}
      onSelect={onChange}
    />
  );
}
