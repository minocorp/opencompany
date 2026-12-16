import { useMutation } from '@tanstack/react-query';
import { orpc, useOptimisticUpdate, type Inputs } from '@/shared/api';
import type { Issue } from '../api/issues.ts';

type IssueChanges = Omit<Inputs['issues']['update'], 'issueId'>;

export function useUpdateIssue() {
  const optimistic = useOptimisticUpdate({
    idKey: 'issueId',
    all: orpc.issues.key(),
    list: orpc.issues.list.key(),
    one: orpc.issues.find.key(),
  });
  const { mutate } = useMutation(orpc.issues.update.mutationOptions(optimistic));
  return (issue: Pick<Issue, 'id'>, changes: IssueChanges) =>
    mutate({ issueId: issue.id, ...changes });
}
