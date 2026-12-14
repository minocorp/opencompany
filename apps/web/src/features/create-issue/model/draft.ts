import { useSyncExternalStore } from 'react';

export type IssueDraft = {
  teamId?: string;
  statusId?: string;
  title?: string;
  description?: string;
  parentId?: string;
  assigneeId?: string;
  projectId?: string;
  cycleId?: string;
  onCreated?: (issue: { identifier: string }) => void;
};

let current: IssueDraft | null = null;
const listeners = new Set<() => void>();

function publish(next: IssueDraft | null) {
  current = next;
  for (const listener of listeners) listener();
}

export const openCreateIssue = (draft: IssueDraft = {}) => publish(draft);

export const closeCreateIssue = () => publish(null);

export const useIssueDraft = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
