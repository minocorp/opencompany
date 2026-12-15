import { useQuery } from '@tanstack/react-query';
import { PlusIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { categoryGroups, issuesQuery, StatusIcon, teamsQuery } from '@/entities/issue';
import type { Project } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { IssueList } from '@/widgets/issue-list';
import { Section } from '@/shared/ui';

export function ProjectIssues({ project, workspace }: { project: Project; workspace: Workspace }) {
  const { data: issues = [] } = useQuery(issuesQuery(workspace.id, { projectId: project.id }));
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const categoryOf = new Map(
    teams.flatMap((team) => team.statuses.map((status) => [status.id, status.category] as const)),
  );
  return (
    <Section
      title="Issues"
      count={issues.length}
      action={
        <Button
          size="xs"
          variant="ghost"
          className="-mr-2"
          onClick={() => openCreateIssue({ projectId: project.id })}
        >
          <PlusIcon /> Add issue
        </Button>
      }
    >
      {issues.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Add issues from any team to track them here.
        </p>
      ) : (
        <div className="-mx-4">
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
    </Section>
  );
}
