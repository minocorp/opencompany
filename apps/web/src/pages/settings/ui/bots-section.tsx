import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { avatarUrl, UserAvatar } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc, type Outputs } from '@/shared/api';
import { BotKeysDialog } from './bot-keys-dialog.tsx';
import { BotSettingsDialog } from './bot-settings-dialog.tsx';
import { ConfirmButton } from './confirm-button.tsx';
import { NameDialog } from './name-dialog.tsx';
import { Section } from './section.tsx';

type Bot = Outputs['bots']['create'];

export function BotsSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState<Bot | null>(null);
  const [editing, setEditing] = useState<Bot | null>(null);
  const list = orpc.bots.list.queryOptions({ input: { workspaceId: workspace.id } });
  const { data: bots = [] } = useQuery(list);
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const create = useMutation(orpc.bots.create.mutationOptions({ onSuccess: refresh }));
  const remove = useMutation(
    orpc.bots.delete.mutationOptions({
      onSuccess: refresh,
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const manager = workspace.role !== 'member';

  return (
    <Section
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
      {bots.length === 0 && <p className="p-4 text-sm text-muted-foreground">No bots yet.</p>}
      {bots.map((bot) => (
        <Item key={bot.id} size="sm">
          <UserAvatar
            name={bot.name}
            seed={bot.id}
            kind="bot"
            src={avatarUrl(bot.id, bot.avatarId)}
            className="size-8"
          />
          <ItemContent>
            <ItemTitle>{bot.name}</ItemTitle>
            {bot.description && <ItemDescription>{bot.description}</ItemDescription>}
          </ItemContent>
          {manager && (
            <ItemActions>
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
                onConfirm={() => remove.mutate({ botId: bot.id })}
              />
            </ItemActions>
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
        onSubmit={async (value) => {
          try {
            const bot = await create.mutateAsync({ workspaceId: workspace.id, ...value });
            setCreating(false);
            setManaging(bot);
          } catch (error) {
            toast.error(errorMessage(error));
          }
        }}
      />
      <BotKeysDialog bot={managing} onClose={() => setManaging(null)} />
      <BotSettingsDialog bot={editing} onClose={() => setEditing(null)} />
    </Section>
  );
}
