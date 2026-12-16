import { createStore } from '@/shared/lib';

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

const draft = createStore<IssueDraft | null>(null);

export const openCreateIssue = (next: IssueDraft = {}) => draft.set(next);

export const closeCreateIssue = () => draft.set(null);

export const useIssueDraft = draft.useValue;
