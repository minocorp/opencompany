import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { orpc } from '@/shared/api';
import { issueQuery, issuesQuery } from '../api/issues.ts';

const identifierPattern = /^[A-Z][A-Z0-9]*-\d+$/;

export function useIssueSearch(workspaceId: string, selectedIds: string[], enabled: boolean) {
  const [query, setQuery] = useState('');
  const text = query.trim();
  const identifier = text.toUpperCase();
  const { data: found = [] } = useQuery({
    ...issuesQuery(workspaceId, text ? { query: text } : {}),
    enabled,
    placeholderData: keepPreviousData,
  });
  const { data: exact } = useQuery({
    ...issueQuery(workspaceId, identifier),
    enabled: enabled && identifierPattern.test(identifier),
  });
  const missing = selectedIds.filter((id) => !found.some((issue) => issue.id === id));
  const selected = useQueries({
    queries: missing.map((issueId) => ({
      ...orpc.issues.get.queryOptions({ input: { issueId } }),
      enabled,
    })),
  });
  const pinned = [...selected.map(({ data }) => data), exact].filter(
    (issue) => issue !== undefined,
  );
  return {
    issues: [...new Map([...pinned, ...found].map((issue) => [issue.id, issue])).values()],
    search: setQuery,
  };
}
