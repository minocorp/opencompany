import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Field, FieldDescription, FieldLabel } from '@opencompany/ui/components/field';
import { avatarUrl, UserAvatar } from '@/entities/member';
import { errorMessage, orpc, type Outputs } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { CopyField, PhotoField } from '@/shared/ui';
import { ConfirmButton } from './confirm-button.tsx';

type Bot = Outputs['bots']['list'][number];
type Details = Outputs['bots']['get'];

const Schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(100),
  description: z.string().trim().max(500),
  eventUrl: z.union([
    z.literal(''),
    z.url({ protocol: /^https?$/, error: 'Enter an http(s) URL' }),
  ]),
});

export function BotSettingsDialog({ bot, onClose }: { bot: Bot | null; onClose: () => void }) {
  return (
    <Dialog open={bot !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {bot && <BotSettings botId={bot.id} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function BotSettings({ botId, onClose }: { botId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const details = orpc.bots.get.queryOptions({ input: { botId } });
  const { data: bot } = useQuery(details);
  const store = (updated: Details) => {
    queryClient.setQueryData(details.queryKey, updated);
    void queryClient.invalidateQueries({ queryKey: orpc.bots.list.key() });
  };
  const options = {
    onSuccess: store,
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const setAvatar = useMutation(orpc.bots.setAvatar.mutationOptions(options));
  const removeAvatar = useMutation(orpc.bots.removeAvatar.mutationOptions(options));
  const regenerate = useMutation(orpc.bots.regenerateSecret.mutationOptions(options));
  const update = useMutation(orpc.bots.update.mutationOptions({ onSuccess: store }));

  if (!bot) return null;
  return (
    <BotForm
      bot={bot}
      onSave={async (value) => {
        try {
          await update.mutateAsync({
            botId,
            name: value.name,
            description: value.description,
            eventUrl: value.eventUrl || null,
          });
          onClose();
        } catch (error) {
          toast.error(errorMessage(error));
        }
      }}
      photo={
        <PhotoField
          preview={
            <UserAvatar
              name={bot.name}
              kind="bot"
              src={avatarUrl(bot.id, bot.avatarId)}
              className="size-16 text-base"
            />
          }
          hasPhoto={Boolean(bot.avatarId)}
          busy={setAvatar.isPending || removeAvatar.isPending}
          onUpload={(file) => setAvatar.mutate({ botId, file })}
          onRemove={() => removeAvatar.mutate({ botId })}
        />
      }
      secret={
        bot.eventSecret && (
          <Field>
            <FieldLabel>Signing secret</FieldLabel>
            <div className="flex gap-2">
              <CopyField value={bot.eventSecret} label="Signing secret" />
              <ConfirmButton
                label="Replace"
                title="Replace the signing secret?"
                description="Requests are signed with the new secret right away. Update the bot before it rejects them."
                confirm="Replace secret"
                onConfirm={() => regenerate.mutate({ botId })}
              />
            </div>
            <FieldDescription>
              Check the OpenCompany-Signature header: v1 is the HMAC-SHA256 of “t.body”.
            </FieldDescription>
          </Field>
        )
      }
    />
  );
}

function BotForm({
  bot,
  photo,
  secret,
  onSave,
}: {
  bot: Details;
  photo: ReactNode;
  secret: ReactNode;
  onSave: (value: z.infer<typeof Schema>) => Promise<void>;
}) {
  const form = useAppForm({
    defaultValues: {
      name: bot.name,
      description: bot.description,
      eventUrl: bot.eventUrl ?? '',
    } as z.infer<typeof Schema>,
    validators: { onSubmit: Schema },
    onSubmit: ({ value }) => onSave(value),
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{bot.name}</DialogTitle>
        <DialogDescription>How the bot looks and where it gets its work.</DialogDescription>
      </DialogHeader>
      {photo}
      <form.AppField name="name">
        {(field) => <field.TextField label="Name" autoComplete="off" />}
      </form.AppField>
      <form.AppField name="description">
        {(field) => <field.TextField label="Description" />}
      </form.AppField>
      <form.AppField name="eventUrl">
        {(field) => (
          <field.TextField
            label="Event URL"
            placeholder="https://"
            description="Mentions, direct messages, assigned issues and commands are sent here. Leave it empty if the bot keeps a live connection."
          />
        )}
      </form.AppField>
      {secret}
      <Field>
        <FieldLabel>Commands</FieldLabel>
        {bot.commands.length === 0 ? (
          <FieldDescription>
            None yet. The bot registers them with PUT /api/bots/me/commands.
          </FieldDescription>
        ) : (
          <ul className="grid gap-1 text-sm">
            {bot.commands.map((command) => (
              <li key={command.name} className="flex gap-2">
                <span className="font-medium">/{command.name}</span>
                <span className="truncate text-muted-foreground">{command.description}</span>
              </li>
            ))}
          </ul>
        )}
      </Field>
      <DialogFooter>
        <form.AppForm>
          <form.SubmitButton>Save</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}
