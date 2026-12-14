import { useMutation, useQuery } from '@tanstack/react-query';
import { EllipsisIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { MemberAvatar, useMembers } from '@/entities/member';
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
import type { Workspace } from '@/entities/workspace';
import { RichTextField, useMessageRenderers } from '@/features/rich-text';
import { errorMessage, orpc } from '@/shared/api';
import { formatRelative, formatTimestamp } from '@/shared/lib';
import { DropdownMenuActions, menuActions } from '@/shared/ui';

export function ProjectUpdates({
  project,
  workspace,
  viewer,
}: {
  project: Project;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const { data: updates = [] } = useQuery(projectUpdatesQuery(project.id));
  return (
    <section aria-label="Updates" className="grid gap-3">
      <h2 className="text-sm font-medium">Updates</h2>
      <UpdateComposer project={project} workspace={workspace} viewer={viewer} />
      {updates.map((update) => (
        <UpdateCard key={update.id} update={update} workspace={workspace} viewer={viewer} />
      ))}
    </section>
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
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const submit = () => {
    if (!body.trim() || post.isPending) return;
    post.mutate({ projectId: project.id, health, body });
  };
  return (
    <div className="grid gap-2 rounded-lg border p-3">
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
        <div role="radiogroup" aria-label="Health" className="flex gap-1">
          {projectHealths.map(({ value, label, color }) => (
            <Button
              key={value}
              type="button"
              role="radio"
              aria-checked={health === value}
              size="xs"
              variant={health === value ? 'secondary' : 'ghost'}
              className={cn(health !== value && 'text-muted-foreground')}
              onClick={() => setHealth(value)}
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: color }}
              />
              {label}
            </Button>
          ))}
        </div>
        <Button
          size="sm"
          className="ml-auto"
          disabled={!body.trim() || post.isPending}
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
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const actions = menuActions(
    (update.authorId === viewer.id || workspace.role !== 'member') && {
      label: 'Delete update',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => remove.mutate({ updateId: update.id }),
    },
  );
  return (
    <article className="grid gap-2 rounded-lg border p-3">
      <header className="flex items-center gap-2 text-sm">
        {author && <MemberAvatar member={author} className="size-5 text-[0.5625rem]" />}
        <span className="font-medium">{author?.name ?? 'Someone'}</span>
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
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="ml-auto"
                  aria-label="Update options"
                />
              }
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuActions actions={actions} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      <div className="text-sm leading-relaxed">
        <MessageBody body={update.body} {...renderers} />
      </div>
    </article>
  );
}
