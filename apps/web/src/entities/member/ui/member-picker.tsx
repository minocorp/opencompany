import { UserRoundIcon } from 'lucide-react';
import { OptionPicker } from '@/shared/ui';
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
    <MemberAvatar member={member} size="xs" />
  ) : (
    <UserRoundIcon className="size-4 text-muted-foreground" />
  );
  return (
    <OptionPicker<string | null>
      placeholder={placeholder}
      trigger={{ variant, label, icon, muted: !member }}
      options={[
        {
          value: null,
          label: emptyLabel,
          icon: <UserRoundIcon className="size-4 text-muted-foreground" />,
        },
        ...members.list.map((option) => ({
          value: option.userId,
          label: option.name,
          keywords: [option.kind],
          icon: <MemberAvatar member={option} size="xs" />,
        })),
      ]}
      selected={(userId) => userId === value}
      onSelect={onChange}
    />
  );
}
