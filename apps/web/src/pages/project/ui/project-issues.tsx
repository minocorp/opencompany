import { useQuery } from '@tanstack/react-query';
import { PlusIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { categoryGroups, issuesQuery, StatusIcon, teamsQuery } from '@/entities/issue';
import type { Project } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { IssueList } from '@/widgets/issue-list';

export function ProjectIssues({ project, workspace }: { project: Project; workspace: Workspace }) {
  const { data: issues = [] } = useQuery(issuesQuery(workspace.id, { projectId: project.id }));
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const categoryOf = new Map(
    teams.flatMap((team) => team.statuses.map((status) => [status.id, status.category] as const)),
  );
  return (
    <section aria-label="Issues" className="grid gap-2">
      <div className="flex items-center justify-between px-4 md:px-8">
        <h2 className="text-sm font-medium">
          Issues{' '}
          {issues.length > 0 && <span className="text-muted-foreground">{issues.length}</span>}
        </h2>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => openCreateIssue({ projectId: project.id })}
        >
          <PlusIcon /> Add issue
        </Button>
      </div>
      {issues.length === 0 ? (
        <p className="px-4 text-sm text-muted-foreground md:px-8">
          Add issues from any team to track them here.
        </p>
      ) : (
        <div className="border-t">
          <IssueList
            workspace={workspace}
            groups={categoryGroups.map(({ category, title, color }) => ({
              key: category,
              title,
              icon: <StatusIcon status={{ category, color }} />,
              issues: issues.filter((issue) => categoryOf.get(issue.statusId) === category),
              collapsed: category === 'completed' || category === 'canceled',
            }))}
          />
        </div>
      )}
    </section>
  );
}
