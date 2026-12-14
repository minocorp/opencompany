import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { errorMessage, orpc, type Inputs } from '@/shared/api';
import type { Issue } from '../api/issues.ts';

type IssueChanges = Omit<Inputs['issues']['update'], 'issueId'>;

export function useUpdateIssue() {
  const queryClient = useQueryClient();
  const patch = (issueId: string, changes: IssueChanges) => {
    const defined = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    ) as Partial<Issue>;
    const apply = (issue: Issue) => (issue.id === issueId ? { ...issue, ...defined } : issue);
    queryClient.setQueriesData<Issue[]>({ queryKey: orpc.issues.list.key() }, (issues) =>
      issues?.map(apply),
    );
    queryClient.setQueriesData<Issue>({ queryKey: orpc.issues.find.key() }, (issue) =>
      issue ? apply(issue) : issue,
    );
  };
  const { mutate } = useMutation(
    orpc.issues.update.mutationOptions({
      onMutate: async ({ issueId, ...changes }) => {
        await queryClient.cancelQueries({ queryKey: orpc.issues.key() });
        patch(issueId, changes);
      },
      onError: (error) => toast.error(errorMessage(error)),
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.issues.key() }),
    }),
  );
  return (issue: Pick<Issue, 'id'>, changes: IssueChanges) =>
    mutate({ issueId: issue.id, ...changes });
}
