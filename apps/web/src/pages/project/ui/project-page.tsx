import { useMutation, useQuery } from '@tanstack/react-query';
import { cn } from '@opencompany/ui/lib/utils';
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
import {
  contentColumn,
  DropdownMenuActions,
  menuActions,
  objectBody,
  PropertiesPanel,
} from '@/shared/ui';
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
    <div className="flex h-full min-h-0">
      <section className="flex min-w-0 flex-1 flex-col">
        <ProjectHeader project={current} workspace={workspace} viewer={viewer} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className={cn(contentColumn, objectBody)}>
            <div className="grid gap-3">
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
            </div>
            <div className="md:hidden">
              <ProjectProperties project={current} workspace={workspace} />
            </div>
            <ProjectProgress project={current} />
            <ProjectIssues project={current} workspace={workspace} />
            <ProjectUpdates project={current} workspace={workspace} viewer={viewer} />
          </div>
        </div>
      </section>
      <PropertiesPanel>
        <ProjectProperties project={current} workspace={workspace} />
      </PropertiesPanel>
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
      parents={[
        <Link key="projects" to="/$workspace/projects" params={{ workspace: workspace.slug }}>
          Projects
        </Link>,
      ]}
      title={project.name}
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
