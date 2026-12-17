import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Input } from '@opencompany/ui/components/input';
import { Label } from '@opencompany/ui/components/label';
import { ToggleGroup, ToggleGroupItem } from '@opencompany/ui/components/toggle-group';
import type { Team } from '@/entities/issue';
import { orpc, toastError } from '@/shared/api';

const lengths = [1, 2, 3, 4, 6, 8];

function thisMonday(now = new Date()) {
  const monday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

export function CycleSettingsDialog({
  team,
  open,
  onOpenChange,
}: {
  team: Team;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && <CycleSettingsForm team={team} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CycleSettingsForm({ team, onDone }: { team: Team; onDone: () => void }) {
  const queryClient = useQueryClient();
  const enabled = team.cycleWeeks !== null;
  const [weeks, setWeeks] = useState<number | null>(team.cycleWeeks ?? 2);
  const [startsOn, setStartsOn] = useState(thisMonday);
  const save = useMutation(
    orpc.teams.update.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: orpc.teams.key() });
        await queryClient.invalidateQueries({ queryKey: orpc.cycles.key() });
        onDone();
      },
      onError: toastError,
    }),
  );
  const unchanged = weeks === team.cycleWeeks;
  const turningOff = enabled && weeks === null;

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({
          teamId: team.id,
          cycles: weeks === null ? null : { weeks, ...(!enabled && { startsOn }) },
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Cycles for {team.name}</DialogTitle>
        <DialogDescription>
          Plan work in fixed stretches. Unfinished issues move to the next cycle when one ends.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label id="cycle-length">Length in weeks</Label>
        <ToggleGroup
          aria-labelledby="cycle-length"
          value={[String(weeks ?? 'off')]}
          onValueChange={([next]) => {
            if (next) setWeeks(next === 'off' ? null : Number(next));
          }}
        >
          {['off', ...lengths].map((option) => (
            <ToggleGroupItem key={option} value={String(option)}>
              {option === 'off' ? 'Off' : option}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {enabled && weeks !== null && !unchanged && (
          <p className="text-xs text-muted-foreground">
            The current cycle keeps its dates. Upcoming cycles move to the new length.
          </p>
        )}
        {turningOff && (
          <p className="text-xs text-muted-foreground">
            The current cycle ends today and upcoming cycles are removed. Their issues stay.
          </p>
        )}
      </div>
      {!enabled && weeks !== null && (
        <div className="grid gap-2">
          <Label htmlFor="cycle-start">First cycle starts</Label>
          <Input
            id="cycle-start"
            type="date"
            value={startsOn}
            required
            onChange={(event) => setStartsOn(event.target.value)}
          />
        </div>
      )}
      <DialogFooter>
        <Button
          type="submit"
          variant={turningOff ? 'destructive' : 'default'}
          disabled={unchanged}
          loading={save.isPending}
        >
          {turningOff ? 'Turn off cycles' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  );
}
