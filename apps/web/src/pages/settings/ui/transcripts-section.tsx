import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronsUpDownIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Switch } from '@opencompany/ui/components/switch';
import { workspacesQuery, type Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { OptionPicker } from '@/shared/ui';
import { Section, SettingRow } from './section.tsx';

const retentions: { value: number | null; label: string }[] = [
  { value: null, label: 'Until the call is deleted' },
  { value: 7, label: '7 days after the call' },
  { value: 30, label: '30 days after the call' },
  { value: 90, label: '90 days after the call' },
  { value: 365, label: '1 year after the call' },
];

export function TranscriptsSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const update = useMutation(
    orpc.workspaces.update.mutationOptions({
      onSuccess: (updated) =>
        queryClient.setQueryData(workspacesQuery().queryKey, (current) =>
          current?.map((item) => (item.id === updated.id ? updated : item)),
        ),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const kept = workspace.transcriptRetentionDays;
  const label =
    retentions.find(({ value }) => value === kept)?.label ?? `${kept} days after the call`;

  return (
    <Section
      title="Call transcripts"
      description="Bots in a call can save what people say. Everyone in the call sees when they do."
    >
      <SettingRow
        label="Let bots save transcripts"
        htmlFor="transcripts-allowed"
        description="Captions still show during the call when this is off."
      >
        <Switch
          id="transcripts-allowed"
          checked={workspace.transcriptsAllowed}
          disabled={update.isPending}
          onCheckedChange={(on) =>
            update.mutate({ workspaceId: workspace.id, transcriptsAllowed: on })
          }
        />
      </SettingRow>
      <SettingRow label="Keep transcripts">
        <OptionPicker
          trigger={
            <Button variant="outline" size="sm" className="w-56 justify-between font-normal">
              <span className="truncate">{label}</span>
              <ChevronsUpDownIcon className="text-muted-foreground" />
            </Button>
          }
          options={retentions}
          selected={(value) => value === kept}
          onSelect={(days) =>
            update.mutate({ workspaceId: workspace.id, transcriptRetentionDays: days })
          }
          placeholder="How long"
          align="end"
          className="w-64"
        />
      </SettingRow>
    </Section>
  );
}
