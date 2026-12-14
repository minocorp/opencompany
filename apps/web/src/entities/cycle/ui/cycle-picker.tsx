import { useQuery } from '@tanstack/react-query';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import { OptionPicker } from '@/shared/ui';
import { cyclesQuery } from '../api/cycles.ts';
import { cycleName, cycleRange, phaseOf } from '../lib/cycle.ts';
import { CycleIcon } from './cycle-icon.tsx';

export function CyclePicker({
  teamId,
  value,
  onChange,
  className,
}: {
  teamId: string;
  value: string | null;
  onChange: (cycleId: string | null) => void;
  className?: string;
}) {
  const { data: cycles = [] } = useQuery(cyclesQuery(teamId));
  const current = cycles.find(({ id }) => id === value);
  const open = cycles.filter((cycle) => phaseOf(cycle) !== 'past');
  return (
    <OptionPicker<string | null>
      placeholder="Move to cycle…"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className={cn('h-8 w-full justify-start gap-2 px-2 font-normal', className)}
        >
          <CycleIcon phase={current ? phaseOf(current) : 'upcoming'} />
          <span className={cn('truncate', !current && 'text-muted-foreground')}>
            {current ? cycleName(current) : 'Cycle'}
          </span>
        </Button>
      }
      options={[
        { value: null, label: 'No cycle' },
        ...open.map((cycle) => ({
          value: cycle.id,
          label: `${cycleName(cycle)}${phaseOf(cycle) === 'current' ? ' · Current' : ''} · ${cycleRange(cycle)}`,
          icon: <CycleIcon phase={phaseOf(cycle)} />,
        })),
      ]}
      selected={(cycleId) => cycleId === value}
      onSelect={onChange}
    />
  );
}
