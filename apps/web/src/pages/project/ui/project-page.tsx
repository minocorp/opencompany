import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { EllipsisIcon, LinkIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { projectQuery, useUpdateProject, type Project } from '@/entities/project';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { AutosaveRichText } from '@/features/rich-text';
import { errorMessage, orpc } from '@/shared/api';
import { copyText, useDocumentTitle } from '@/shared/lib';
import { DropdownMenuActions, menuActions } from '@/shared/ui';
import { PageHeader } from '@/widgets/page-header';
import { ProjectIssues } from './project-issues.tsx';
import { ProjectProgress } from './project-progress.tsx';
import { ProjectProperties } from './project-properties.tsx';
import { ProjectTitle } from './project-title.tsx';
import { ProjectUpdates } from './project-updates.tsx';

export function ProjectPage({
  workspace,
  viewer,
  projectId,
}: {
  workspace: Workspace;
  viewer: Viewer;
  projectId: string;
}) {
  const project = useQuery(projectQuery(projectId));
  const update = useUpdateProject();
  useDocumentTitle(project.data?.name, workspace.name);

  if (project.isError)
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Project not found</EmptyTitle>
          <EmptyDescription>It may have been deleted.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  if (!project.data)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );

  const current = project.data;
  return (
    <div className="flex h-full flex-col">
      <ProjectHeader project={current} workspace={workspace} viewer={viewer} />
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="grid gap-6 pt-6 pb-10">
            <div className="grid gap-4 px-4 md:px-8">
              <ProjectTitle key={current.id} project={current} />
              <AutosaveRichText
                documentKey={current.id}
                value={current.description}
                onSave={(description) => update(current, { description })}
                workspace={workspace}
                viewerId={viewer.id}
                label="Description"
                placeholder="What is this project about?"
              />
              <div className="rounded-lg border p-2 md:hidden">
                <ProjectProperties project={current} workspace={workspace} />
              </div>
              <ProjectProgress project={current} />
            </div>
            <ProjectIssues project={current} workspace={workspace} />
            <div className="px-4 md:px-8">
              <ProjectUpdates project={current} workspace={workspace} viewer={viewer} />
            </div>
          </div>
        </div>
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l p-3 md:block">
          <ProjectProperties project={current} workspace={workspace} />
        </aside>
      </div>
    </div>
  );
}

function ProjectHeader({
  project,
  workspace,
  viewer,
}: {
  project: Project;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const remove = useMutation(
    orpc.projects.delete.mutationOptions({
      onSuccess: () =>
        void navigate({ to: '/$workspace/projects', params: { workspace: workspace.slug } }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const actions = menuActions(
    {
      label: 'Copy link',
      icon: LinkIcon,
      onSelect: () =>
        void copyText(`${location.origin}/${workspace.slug}/project/${project.id}`, 'Link copied'),
    },
    (project.creatorId === viewer.id || workspace.role !== 'member') && {
      label: 'Delete project',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => setDeleting(true),
    },
  );
  return (
    <PageHeader
      title={
        <span className="flex items-center gap-1.5">
          <Link
            to="/$workspace/projects"
            params={{ workspace: workspace.slug }}
            className="text-muted-foreground hover:text-foreground"
          >
            Projects
          </Link>
          <span className="text-muted-foreground">›</span>
          <span className="truncate">{project.name}</span>
        </span>
      }
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label="Project options" />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuActions actions={actions} />
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${project.name}?`}
        description="The project and its updates are removed. Its issues stay, without a project."
        confirm="Delete"
        onConfirm={() => remove.mutate({ projectId: project.id })}
      />
    </PageHeader>
  );
}
