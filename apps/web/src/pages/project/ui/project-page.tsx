import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { LinkIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { useIsMobile } from '@opencompany/ui/hooks/use-mobile';
import { cn } from '@opencompany/ui/lib/utils';
import { projectLink, projectQuery, useUpdateProject, type Project } from '@/entities/project';
import type { Viewer } from '@/entities/session';
import { canManage, type Workspace } from '@/entities/workspace';
import { useIssueDefaults } from '@/features/create-issue';
import { AutosaveRichText } from '@/features/rich-text';
import { orpc, toastError } from '@/shared/api';
import { copyText, useDocumentTitle } from '@/shared/lib';
import {
  ActionsMenu,
  contentColumn,
  EditableTitle,
  menuActions,
  objectBody,
  PropertiesPanel,
} from '@/shared/ui';
import { PageHeader, PageStatus } from '@/widgets/page-header';
import { ProjectIssues } from './project-issues.tsx';
import { ProjectProgress } from './project-progress.tsx';
import { ProjectProperties } from './project-properties.tsx';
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
  const isMobile = useIsMobile();
  useDocumentTitle(project.data?.name, workspace.name);
  useIssueDefaults({ projectId: project.data?.id });

  const current = project.data;
  if (!current || current.workspaceId !== workspace.id)
    return (
      <PageStatus
        {...(!current && { query: project })}
        notFound={{ title: 'Project not found', description: 'It may have been deleted.' }}
      />
    );

  return (
    <div className="flex h-full min-h-0">
      <section className="flex min-w-0 flex-1 flex-col">
        <ProjectHeader project={current} workspace={workspace} viewer={viewer} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className={cn(contentColumn, objectBody)}>
            <div className="grid gap-3">
              <EditableTitle
                key={current.id}
                value={current.name}
                label="Project name"
                maxLength={120}
                onSave={(name) => update(current, { name })}
              />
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
            {isMobile && <ProjectProperties project={current} workspace={workspace} />}
            <ProjectProgress project={current} />
            <ProjectIssues project={current} workspace={workspace} />
            <ProjectUpdates project={current} workspace={workspace} viewer={viewer} />
          </div>
        </div>
      </section>
      {!isMobile && (
        <PropertiesPanel>
          <ProjectProperties project={current} workspace={workspace} />
        </PropertiesPanel>
      )}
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
      onError: toastError,
    }),
  );
  const actions = menuActions(
    {
      label: 'Copy link',
      icon: LinkIcon,
      onSelect: () => void copyText(projectLink(workspace.slug, project.id), 'Link copied'),
    },
    canManage(workspace, project.creatorId, viewer.id) && {
      label: 'Delete project',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => setDeleting(true),
    },
  );
  return (
    <>
      <PageHeader
        parents={[
          <Link key="projects" to="/$workspace/projects" params={{ workspace: workspace.slug }}>
            Projects
          </Link>,
        ]}
        title={project.name}
      >
        <ActionsMenu label="Project options" actions={actions} />
      </PageHeader>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${project.name}?`}
        description="The project and its updates are removed. Its issues stay, without a project."
        confirm="Delete"
        onConfirm={() => remove.mutateAsync({ projectId: project.id })}
      />
    </>
  );
}
