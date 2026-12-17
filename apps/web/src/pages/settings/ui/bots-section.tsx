import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { avatarUrl, UserAvatar } from '@/entities/member';
import { isManager, type Workspace } from '@/entities/workspace';
import { orpc, toastError, type Outputs } from '@/shared/api';
import { BotKeysDialog } from './bot-keys-dialog.tsx';
import { BotSettingsDialog } from './bot-settings-dialog.tsx';
import { ConfirmButton } from './confirm-button.tsx';
import { NameDialog } from './name-dialog.tsx';
import { RowActions, RowsState, SettingsSection } from './section.tsx';

type Bot = Outputs['bots']['create'];

export function BotsSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState<Bot | null>(null);
  const [editing, setEditing] = useState<Bot | null>(null);
  const list = orpc.bots.list.queryOptions({ input: { workspaceId: workspace.id } });
  const bots = useQuery(list);
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const create = useMutation(
    orpc.bots.create.mutationOptions({ onSuccess: refresh, onError: toastError }),
  );
  const remove = useMutation(
    orpc.bots.delete.mutationOptions({ onSuccess: refresh, onError: toastError }),
  );
  const manager = isManager(workspace);

  return (
    <SettingsSection
      title="Workspace bots"
      description="Bots are members that act through API keys: integrations, scripts and AI agents."
      action={
        manager && (
          <Button size="sm" onClick={() => setCreating(true)}>
            Create bot
          </Button>
        )
      }
    >
      <RowsState query={bots} count={bots.data?.length ?? 0} empty="No bots yet." />
      {bots.data?.map((bot) => (
        <Item key={bot.id} render={<li />}>
          <ItemMedia>
            <UserAvatar
              name={bot.name}
              seed={bot.id}
              kind="bot"
              src={avatarUrl(bot.id, bot.avatarId)}
              size="xs"
            />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>{bot.name}</ItemTitle>
            {bot.description && <ItemDescription>{bot.description}</ItemDescription>}
          </ItemContent>
          {manager && (
            <RowActions>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${bot.name} settings`}
                onClick={() => setEditing(bot)}
              >
                Settings
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${bot.name} keys`}
                onClick={() => setManaging(bot)}
              >
                Keys
              </Button>
              <ConfirmButton
                label="Delete"
                title={`Delete ${bot.name}?`}
                description="The bot and its keys are removed. Its messages stay."
                confirm="Delete bot"
                onConfirm={() => remove.mutateAsync({ botId: bot.id })}
              />
            </RowActions>
          )}
        </Item>
      ))}
      <NameDialog
        open={creating}
        onOpenChange={setCreating}
        title="Create a bot"
        description="It joins the workspace as a member."
        submit="Create"
        withDescription
        onSubmit={async (value) =>
          setManaging(await create.mutateAsync({ workspaceId: workspace.id, ...value }))
        }
      />
      <BotKeysDialog bot={managing} onClose={() => setManaging(null)} />
      <BotSettingsDialog bot={editing} onClose={() => setEditing(null)} />
    </SettingsSection>
  );
}
