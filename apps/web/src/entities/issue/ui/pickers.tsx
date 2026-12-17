import { useQuery } from '@tanstack/react-query';
import { TagIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { OptionPicker, propertyButton } from '@/shared/ui';
import { labelsQuery, type IssueStatus } from '../api/issues.ts';
import { priorities, priorityLabel } from '../lib/priority.ts';
import { LabelChip } from './label-chip.tsx';
import { PriorityIcon } from './priority-icon.tsx';
import { StatusIcon } from './status-icon.tsx';

type Variant = 'field' | 'icon';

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
      trigger={{
        variant,
        label: current?.name ?? 'Status',
        icon: current && <StatusIcon status={current} />,
      }}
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
      trigger={{
        variant,
        label: priorityLabel(value),
        icon: <PriorityIcon priority={value} decorative />,
      }}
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
        <Button variant="ghost" className={`${propertyButton} h-auto min-h-8 flex-wrap gap-1 py-1`}>
          {chosen.length > 0 ? (
            chosen.map((label) => <LabelChip key={label.id} label={label} />)
          ) : (
            <>
              <TagIcon className="text-muted-foreground" />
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
