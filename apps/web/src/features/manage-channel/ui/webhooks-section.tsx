import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontalIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Input } from '@opencompany/ui/components/input';
import { UserAvatar } from '@/entities/member';
import { errorMessage, orpc, type Outputs } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { CopyField, PhotoField } from '@/shared/ui';

type Webhook = Outputs['webhooks']['list'][number];

const photoOf = (webhook: Webhook) =>
  webhook.avatarId ? `/avatars/webhooks/${webhook.id}/${webhook.avatarId}` : undefined;

function IssuedUrl({ url, onDone }: { url: string; onDone: () => void }) {
  return (
    <div className="grid gap-2 rounded-lg border bg-muted/40 p-3">
      <p className="text-sm font-medium">Copy the URL now. It won’t be shown again.</p>
      <CopyField value={url} label="Webhook URL" />
      <CopyField
        value={`curl -X POST -H 'content-type: application/json' -d '{"text":"Hello"}' ${url}`}
        label="Example request"
      />
      <Button type="button" size="sm" variant="ghost" className="justify-self-end" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

function WebhookRow({
  webhook,
  onIssued,
  onChanged,
}: {
  webhook: Webhook;
  onIssued: (url: string) => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(webhook.name);
  const onError = (error: unknown) => toast.error(errorMessage(error));
  const rename = useMutation(
    orpc.webhooks.update.mutationOptions({ onSuccess: onChanged, onError }),
  );
  const setAvatar = useMutation(
    orpc.webhooks.setAvatar.mutationOptions({ onSuccess: onChanged, onError }),
  );
  const removeAvatar = useMutation(
    orpc.webhooks.removeAvatar.mutationOptions({ onSuccess: onChanged, onError }),
  );
  const regenerate = useMutation(
    orpc.webhooks.regenerate.mutationOptions({ onSuccess: ({ url }) => onIssued(url), onError }),
  );
  const remove = useMutation(
    orpc.webhooks.delete.mutationOptions({ onSuccess: onChanged, onError }),
  );
  const target = { webhookId: webhook.id };

  const save = () => {
    const trimmed = name.trim();
    setEditing(false);
    if (trimmed && trimmed !== webhook.name) rename.mutate({ ...target, name: trimmed });
    else setName(webhook.name);
  };

  return (
    <li className="grid gap-3 py-2">
      <div className="flex items-center gap-3">
        <UserAvatar name={webhook.name} kind="bot" src={photoOf(webhook)} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{webhook.name}</p>
          <p className="text-xs text-muted-foreground">Created {formatDate(webhook.createdAt)}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`${webhook.name} options`}
              />
            }
          >
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40">
            <DropdownMenuItem onClick={() => setEditing(true)}>Edit</DropdownMenuItem>
            <DropdownMenuItem onClick={() => regenerate.mutate(target)}>New URL</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {editing && (
        <div className="grid gap-3 rounded-lg border p-3">
          <PhotoField
            preview={
              <UserAvatar
                name={webhook.name}
                kind="bot"
                src={photoOf(webhook)}
                className="size-12"
              />
            }
            hasPhoto={Boolean(webhook.avatarId)}
            busy={setAvatar.isPending || removeAvatar.isPending}
            onUpload={(file) => setAvatar.mutate({ ...target, file })}
            onRemove={() => removeAvatar.mutate(target)}
          />
          <div className="flex gap-2">
            <Input
              aria-label="Webhook name"
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                save();
              }}
            />
            <Button type="button" size="sm" onClick={save}>
              Done
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${webhook.name}?`}
        description="Its URL stops working. Messages it posted stay."
        confirm="Delete webhook"
        onConfirm={() => remove.mutate(target)}
      />
    </li>
  );
}

export function WebhooksSection({ channelId }: { channelId: string }) {
  const queryClient = useQueryClient();
  const list = orpc.webhooks.list.queryOptions({ input: { channelId } });
  const { data: webhooks = [] } = useQuery(list);
  const [issued, setIssued] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: list.queryKey });
  const create = useMutation(
    orpc.webhooks.create.mutationOptions({
      onSuccess: ({ url }) => {
        setNaming(null);
        setIssued(url);
        refresh();
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  const submit = () => {
    const name = naming?.trim();
    if (name) create.mutate({ channelId, name });
  };

  return (
    <section className="grid gap-2 border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">Webhooks</h3>
          <p className="text-xs text-muted-foreground">
            Let other services post here by sending {'{"text": "…"}'} to a URL.
          </p>
        </div>
        {naming === null && (
          <Button type="button" size="sm" variant="outline" onClick={() => setNaming('')}>
            <PlusIcon />
            New webhook
          </Button>
        )}
      </div>
      {naming !== null && (
        <div className="flex gap-2">
          <Input
            aria-label="Webhook name"
            placeholder="Name, like GitHub or Uptime"
            value={naming}
            maxLength={80}
            ref={(element) => element?.focus()}
            onChange={(event) => setNaming(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
              if (event.key === 'Escape') {
                event.stopPropagation();
                setNaming(null);
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            disabled={!naming.trim() || create.isPending}
            onClick={submit}
          >
            Create
          </Button>
        </div>
      )}
      {issued && <IssuedUrl url={issued} onDone={() => setIssued(null)} />}
      {webhooks.length > 0 && (
        <ul className="divide-y">
          {webhooks.map((webhook) => (
            <WebhookRow
              key={webhook.id}
              webhook={webhook}
              onIssued={setIssued}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
