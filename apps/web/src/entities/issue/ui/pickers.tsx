import { useQuery } from '@tanstack/react-query';
import { TagIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { DateField, OptionPicker, propertyButton } from '@/shared/ui';
import { labelsQuery, type IssueStatus } from '../api/issues.ts';
import { priorities, priorityLabel } from '../lib/priority.ts';
import { LabelChip } from './label-chip.tsx';
import { PriorityIcon } from './priority-icon.tsx';
import { StatusIcon } from './status-icon.tsx';

type Variant = 'field' | 'icon';

function triggerFor(variant: Variant, label: string, icon: ReactNode) {
  return variant === 'icon' ? (
    <Button variant="ghost" size="icon-sm" className="-m-1.5" aria-label={label} title={label}>
      {icon}
    </Button>
  ) : (
    <Button variant="ghost" size="sm" className={propertyButton}>
      {icon}
      <span className="truncate">{label}</span>
    </Button>
  );
}

export function StatusPicker({
  statuses,
  value,
  onChange,
  variant = 'field',
}: {
  statuses: IssueStatus[];
  value: string;
  onChange: (statusId: string) => void;
  variant?: Variant;
}) {
  const current = statuses.find((status) => status.id === value);
  return (
    <OptionPicker
      placeholder="Change status…"
      trigger={triggerFor(
        variant,
        current?.name ?? 'Status',
        current && <StatusIcon status={current} />,
      )}
      options={statuses.map((status) => ({
        value: status.id,
        label: status.name,
        icon: <StatusIcon status={status} />,
      }))}
      selected={(statusId) => statusId === value}
      onSelect={onChange}
    />
  );
}

export function PriorityPicker({
  value,
  onChange,
  variant = 'field',
}: {
  value: number;
  onChange: (priority: number) => void;
  variant?: Variant;
}) {
  return (
    <OptionPicker
      placeholder="Set priority…"
      trigger={triggerFor(
        variant,
        priorityLabel(value),
        <PriorityIcon priority={value} decorative />,
      )}
      options={priorities.map((priority) => ({
        value: priority.value,
        label: priority.label,
        icon: <PriorityIcon priority={priority.value} decorative />,
      }))}
      selected={(priority) => priority === value}
      onSelect={onChange}
    />
  );
}

export function LabelPicker({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string;
  value: string[];
  onChange: (labelIds: string[]) => void;
}) {
  const { data: labels = [] } = useQuery(labelsQuery(workspaceId));
  const chosen = labels.filter((label) => value.includes(label.id));
  return (
    <OptionPicker
      multiple
      placeholder="Add labels…"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className="h-auto min-h-8 w-full flex-wrap justify-start gap-1 px-2 py-1 font-normal"
        >
          {chosen.length > 0 ? (
            chosen.map((label) => <LabelChip key={label.id} label={label} />)
          ) : (
            <>
              <TagIcon className="size-4 text-muted-foreground" />
              <span className="text-muted-foreground">Labels</span>
            </>
          )}
        </Button>
      }
      options={labels.map((label) => ({
        value: label.id,
        label: label.name,
        icon: (
          <span
            aria-hidden
            className="size-2.5 rounded-full"
            style={{ backgroundColor: label.color }}
          />
        ),
      }))}
      selected={(labelId) => value.includes(labelId)}
      onSelect={(labelId) =>
        onChange(
          value.includes(labelId) ? value.filter((id) => id !== labelId) : [...value, labelId],
        )
      }
    />
  );
}

export function DueDatePicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (dueDate: string | null) => void;
}) {
  return <DateField label="Due date" value={value} onChange={onChange} />;
}
