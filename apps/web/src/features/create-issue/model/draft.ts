import { useEffect } from 'react';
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

type IssueDefaults = Pick<IssueDraft, 'teamId' | 'projectId' | 'cycleId'>;

const draft = createStore<IssueDraft | null>(null);
const defaults = createStore<IssueDefaults>({});

/** Opens the dialog. What the page in view says (see `useIssueDefaults`) fills what `next` leaves out. */
export const openCreateIssue = (next: IssueDraft = {}) => draft.set({ ...defaults.get(), ...next });

export const closeCreateIssue = () => draft.set(null);

export const useIssueDraft = draft.useValue;

/** A page calls this so that new issues, from the C shortcut too, start in what it shows. */
export function useIssueDefaults({
  teamId,
  projectId,
  cycleId,
}: {
  teamId?: string | undefined;
  projectId?: string | undefined;
  cycleId?: string | undefined;
}) {
  useEffect(() => {
    defaults.set({
      ...(teamId && { teamId }),
      ...(projectId && { projectId }),
      ...(cycleId && { cycleId }),
    });
    return () => defaults.set({});
  }, [teamId, projectId, cycleId]);
}
