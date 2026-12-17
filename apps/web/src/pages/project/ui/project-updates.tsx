import { useMutation, useQuery } from '@tanstack/react-query';
import { Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { ToggleGroup, ToggleGroupItem } from '@opencompany/ui/components/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { MemberAvatar, unknownPerson, useMembers } from '@/entities/member';
import { MessageBody } from '@/entities/message';
import {
  HealthBadge,
  projectHealths,
  projectUpdatesQuery,
  type Project,
  type ProjectHealth,
  type ProjectUpdate,
} from '@/entities/project';
import type { Viewer } from '@/entities/session';
import { canManage, type Workspace } from '@/entities/workspace';
import { RichTextField, useMessageRenderers } from '@/features/rich-text';
import { orpc, toastError } from '@/shared/api';
import { formatRelative, formatTimestamp } from '@/shared/lib';
import { ActionsMenu, Loading, LoadError, menuActions, Section } from '@/shared/ui';

export function ProjectUpdates({
  project,
  workspace,
  viewer,
}: {
  project: Project;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const updates = useQuery(projectUpdatesQuery(project.id));
  return (
    <Section title="Updates">
      <UpdateComposer project={project} workspace={workspace} viewer={viewer} />
      {updates.isPending ? (
        <Loading className="h-16" />
      ) : updates.isLoadingError ? (
        <LoadError className="py-6" onRetry={() => void updates.refetch()} />
      ) : (
        <div className="grid gap-6">
          {updates.data.map((update) => (
            <UpdateCard key={update.id} update={update} workspace={workspace} viewer={viewer} />
          ))}
        </div>
      )}
    </Section>
  );
}

function UpdateComposer({
  project,
  workspace,
  viewer,
}: {
  project: Project;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const [health, setHealth] = useState<ProjectHealth>(project.health ?? 'on_track');
  const [body, setBody] = useState('');
  const [generation, setGeneration] = useState(0);
  const post = useMutation(
    orpc.projectUpdates.create.mutationOptions({
      onSuccess: () => {
        setBody('');
        setGeneration((value) => value + 1);
      },
      onError: toastError,
    }),
  );
  const submit = () => {
    if (!body.trim() || post.isPending) return;
    post.mutate({ projectId: project.id, health, body });
  };
  return (
    <div className="grid gap-2 rounded-xl bg-field p-3">
      <RichTextField
        key={generation}
        workspace={workspace}
        viewerId={viewer.id}
        label="Project update"
        placeholder="How is the project going?"
        className="min-h-12"
        initial=""
        onChange={setBody}
        onSubmit={submit}
      />
      <div className="flex flex-wrap items-center gap-1">
        <ToggleGroup
          aria-label="Health"
          value={[health]}
          onValueChange={([next]) => {
            const chosen = projectHealths.find(({ value }) => value === next);
            if (chosen) setHealth(chosen.value);
          }}
        >
          {projectHealths.map(({ value, label, color }) => (
            <ToggleGroupItem key={value} value={value}>
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: color }}
              />
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          size="sm"
          className="ml-auto"
          disabled={!body.trim()}
          loading={post.isPending}
          onClick={submit}
        >
          Post update
        </Button>
      </div>
    </div>
  );
}

function UpdateCard({
  update,
  workspace,
  viewer,
}: {
  update: ProjectUpdate;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const members = useMembers(workspace.id);
  const renderers = useMessageRenderers(workspace, viewer.id);
  const author = update.authorId ? members.byId.get(update.authorId) : undefined;
  const remove = useMutation(
    orpc.projectUpdates.delete.mutationOptions({
      onError: toastError,
    }),
  );
  const [deleting, setDeleting] = useState(false);
  const actions = menuActions(
    canManage(workspace, update.authorId, viewer.id) && {
      label: 'Delete update',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => setDeleting(true),
    },
  );
  return (
    <article className="grid gap-2">
      <header className="flex items-center gap-2 text-sm">
        {author && <MemberAvatar member={author} size="xs" />}
        <span className="min-w-0 truncate font-medium">{author?.name ?? unknownPerson}</span>
        <HealthBadge health={update.health} />
        <Tooltip>
          <TooltipTrigger
            render={
              <time
                dateTime={update.createdAt.toISOString()}
                className="text-xs text-muted-foreground"
              />
            }
          >
            {formatRelative(update.createdAt)}
          </TooltipTrigger>
          <TooltipContent>{formatTimestamp(update.createdAt)}</TooltipContent>
        </Tooltip>
        {actions.length > 0 && (
          <ActionsMenu
            label="Update options"
            size="icon-xs"
            triggerClassName="-mr-1.5 ml-auto"
            actions={actions}
          />
        )}
      </header>
      <div className="text-md">
        <MessageBody body={update.body} {...renderers} />
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this update?"
        description="It is removed from the project for everyone."
        confirm="Delete"
        onConfirm={() => remove.mutateAsync({ updateId: update.id })}
      />
    </article>
  );
}
