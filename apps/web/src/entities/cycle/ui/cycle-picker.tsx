import { useQuery } from '@tanstack/react-query';
import { OptionPicker } from '@/shared/ui';
import { cyclesQuery } from '../api/cycles.ts';
import { cycleName, cycleRange, phaseOf } from '../lib/cycle.ts';
import { CycleIcon } from './cycle-icon.tsx';

export function CyclePicker({
  teamId,
  value,
  onChange,
}: {
  teamId: string;
  value: string | null;
  onChange: (cycleId: string | null) => void;
}) {
  const { data: cycles = [] } = useQuery(cyclesQuery(teamId));
  const current = cycles.find(({ id }) => id === value);
  const open = cycles.filter((cycle) => phaseOf(cycle) !== 'past');
  return (
    <OptionPicker<string | null>
      placeholder="Move to cycle…"
      trigger={{
        label: current ? cycleName(current) : 'Cycle',
        icon: <CycleIcon phase={current ? phaseOf(current) : 'upcoming'} />,
        muted: !current,
      }}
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
