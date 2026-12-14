import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { HexagonIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { MemberAvatar, useMembers } from '@/entities/member';
import { HealthBadge, ProjectIcon, projectsQuery, type Project } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { CreateProjectDialog } from './create-project-dialog.tsx';
import { formatDueDate, useDocumentTitle } from '@/shared/lib';
import { ProgressRing } from '@/shared/ui';
import { PageHeader } from '@/widgets/page-header';

const share = ({ scope, completed }: Pick<Project, 'scope' | 'completed'>) =>
  scope === 0 ? 0 : completed / scope;

export function ProjectsPage({ workspace }: { workspace: Workspace }) {
  useDocumentTitle('Projects', workspace.name);
  const [creating, setCreating] = useState(false);
  const { data: projects = [], isPending } = useQuery(projectsQuery(workspace.id));
  const members = useMembers(workspace.id);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Projects">
        <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
          <PlusIcon /> New project
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isPending ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : projects.length === 0 ? (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HexagonIcon />
              </EmptyMedia>
              <EmptyTitle>No projects yet</EmptyTitle>
              <EmptyDescription>
                Group issues from any team around a goal and a target date.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => setCreating(true)}>
                <PlusIcon /> New project
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ul aria-label="Projects">
            {projects.map((project) => {
              const lead = project.leadId ? members.byId.get(project.leadId) : undefined;
              const done = share(project);
              return (
                <li key={project.id}>
                  <Link
                    to="/$workspace/project/$projectId"
                    params={{ workspace: workspace.slug, projectId: project.id }}
                    className="flex h-11 items-center gap-3 border-b px-4 text-sm hover:bg-muted/40"
                  >
                    <ProjectIcon status={project.status} />
                    <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
                    {project.health && (
                      <HealthBadge health={project.health} className="hidden sm:inline-flex" />
                    )}
                    <span className="hidden w-20 text-right text-xs text-muted-foreground md:block">
                      {project.targetDate ? formatDueDate(project.targetDate) : ''}
                    </span>
                    <span className="flex w-6 justify-center">
                      {lead && <MemberAvatar member={lead} className="size-5 text-[0.5625rem]" />}
                    </span>
                    <span className="flex w-14 items-center justify-end gap-1.5 text-xs text-muted-foreground tabular-nums">
                      <ProgressRing value={done} className="size-3.5" />
                      {Math.round(done * 100)}%
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <CreateProjectDialog workspace={workspace} open={creating} onOpenChange={setCreating} />
    </div>
  );
}
