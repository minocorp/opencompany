import { useQuery } from '@tanstack/react-query';
import { PlusIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { groupsByCategory, issuesQuery, teamsQuery } from '@/entities/issue';
import type { Project } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { Loading, LoadError, Section } from '@/shared/ui';
import { IssueList } from '@/widgets/issue-list';

export function ProjectIssues({ project, workspace }: { project: Project; workspace: Workspace }) {
  const issues = useQuery(issuesQuery(workspace.id, { projectId: project.id }));
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  return (
    <Section
      title="Issues"
      {...(issues.data && { count: issues.data.length })}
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
      {issues.isPending ? (
        <Loading className="h-16" />
      ) : issues.isLoadingError ? (
        <LoadError className="py-6" onRetry={() => void issues.refetch()} />
      ) : issues.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Add issues from any team to track them here.
        </p>
      ) : (
        <div className="-mx-4">
          <IssueList workspace={workspace} groups={groupsByCategory(teams, issues.data)} />
        </div>
      )}
    </Section>
  );
}
