import { cn } from '@opencompany/ui/lib/utils';
import { UserAvatar, type Member } from '@/entities/member';

export function MentionMenu({
  items,
  index,
  onSelect,
}: {
  items: Member[];
  index: number;
  onSelect: (member: Member) => void;
}) {
  return (
    <div
      role="listbox"
      aria-label="People"
      className="absolute bottom-full left-0 z-10 mb-2 w-72 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {items.length === 0 && (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">No one found</p>
      )}
      {items.map((member, position) => (
        <div
          key={member.userId}
          role="option"
          aria-selected={position === index}
          tabIndex={-1}
          className={cn(
            'flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm',
            position === index && 'bg-accent text-accent-foreground',
          )}
          onMouseDown={(event) => {
            event.preventDefault();
            onSelect(member);
          }}
        >
          <UserAvatar name={member.name} kind={member.kind} className="size-5" />
          <span className="truncate">{member.name}</span>
        </div>
      ))}
    </div>
  );
}
