import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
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
import type { Team } from '@/entities/issue';
import { errorMessage, orpc } from '@/shared/api';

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
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const unchanged = weeks === team.cycleWeeks;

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
        <Label id="cycle-length">Length</Label>
        <div role="radiogroup" aria-labelledby="cycle-length" className="flex flex-wrap gap-1">
          {[null, ...lengths].map((option) => (
            <Button
              key={option ?? 'off'}
              type="button"
              role="radio"
              aria-checked={weeks === option}
              size="sm"
              variant={weeks === option ? 'secondary' : 'outline'}
              onClick={() => setWeeks(option)}
            >
              {option === null ? 'Off' : `${option} ${option === 1 ? 'week' : 'weeks'}`}
            </Button>
          ))}
        </div>
        {enabled && weeks !== null && !unchanged && (
          <p className="text-xs text-muted-foreground">
            The current cycle keeps its dates. Upcoming cycles move to the new length.
          </p>
        )}
        {enabled && weeks === null && (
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
        <Button type="submit" disabled={unchanged || save.isPending}>
          {enabled && weeks === null ? 'Turn off cycles' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  );
}
