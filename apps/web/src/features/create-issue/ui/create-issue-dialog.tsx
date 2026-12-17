import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  useEffect,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Kbd } from '@opencompany/ui/components/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import {
  defaultStatus,
  LabelPicker,
  PriorityPicker,
  StatusPicker,
  teamsQuery,
  type Team,
} from '@/entities/issue';
import { CyclePicker } from '@/entities/cycle';
import { MemberPicker } from '@/entities/member';
import { ProjectPicker } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';
import { isTypingTarget, modifierKey } from '@/shared/lib';
import { ButtonRow, DateField, objectTitle, OptionPicker } from '@/shared/ui';
import {
  closeCreateIssue,
  openCreateIssue,
  useIssueDraft,
  type IssueDraft,
} from '../model/draft.ts';

type Values = {
  teamId: string;
  statusId: string;
  title: string;
  description: string;
  priority: number;
  assigneeId: string | null;
  labelIds: string[];
  dueDate: string | null;
  parentId: string | null;
  projectId: string | null;
  cycleId: string | null;
};

function initialValues(draft: IssueDraft, teams: Team[]): Values | null {
  const team = teams.find(({ id }) => id === draft.teamId) ?? teams[0];
  if (!team) return null;
  return {
    teamId: team.id,
    statusId: draft.statusId ?? defaultStatus(team).id,
    title: draft.title ?? '',
    description: draft.description ?? '',
    priority: 0,
    assigneeId: draft.assigneeId ?? null,
    labelIds: [],
    dueDate: null,
    parentId: draft.parentId ?? null,
    projectId: draft.projectId ?? null,
    cycleId: draft.teamId === team.id ? (draft.cycleId ?? null) : null,
  };
}

type DescriptionField = (props: {
  initial: string;
  onChange: (markdown: string) => void;
  onSubmit: () => void;
}) => ReactNode;

export function CreateIssueHost({
  workspace,
  renderDescription,
}: {
  workspace: Workspace;
  renderDescription: DescriptionField;
}) {
  const draft = useIssueDraft();
  const { data: teams, isPending, isError } = useQuery(teamsQuery(workspace.id));
  const values = draft && teams ? initialValues(draft, teams) : null;
  const cannotOpen = draft !== null && !values && !isPending;

  useEffect(() => {
    if (!cannotOpen) return;
    toast.error(
      isError ? 'Couldn’t load the teams. Try again.' : 'Create a team before adding issues.',
    );
    closeCreateIssue();
  }, [cannotOpen, isError]);

  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'c' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      openCreateIssue();
    };
    window.addEventListener('keydown', open);
    return () => window.removeEventListener('keydown', open);
  }, []);

  return (
    <Dialog open={Boolean(values)} onOpenChange={(open) => !open && closeCreateIssue()}>
      <DialogContent
        className="sm:max-w-2xl"
        initialFocus={() => document.querySelector<HTMLElement>('[data-issue-title]')}
      >
        {values && teams && (
          <CreateIssueForm
            workspace={workspace}
            teams={teams}
            initial={values}
            onCreated={draft?.onCreated}
            renderDescription={renderDescription}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreateIssueForm({
  workspace,
  teams,
  initial,
  onCreated,
  renderDescription,
}: {
  workspace: Workspace;
  teams: Team[];
  initial: Values;
  onCreated: IssueDraft['onCreated'];
  renderDescription: DescriptionField;
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const set = (changes: Partial<Values>) => setValues((previous) => ({ ...previous, ...changes }));
  const team = teams.find(({ id }) => id === values.teamId)!;
  const create = useMutation(
    orpc.issues.create.mutationOptions({
      onSuccess: (issue) => {
        closeCreateIssue();
        onCreated?.(issue);
        toast.success(`${issue.identifier} created`, {
          description: issue.title,
          action: {
            label: 'Open',
            onClick: () =>
              void navigate({
                to: '/$workspace/issue/$identifier',
                params: { workspace: workspace.slug, identifier: issue.identifier },
              }),
          },
        });
      },
      onError: toastError,
    }),
  );

  const submit = () => {
    if (!values.title.trim() || create.isPending) return;
    create.mutate(values);
  };
  const submitShortcut = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    submit();
  };

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader className="flex-row items-center gap-2">
        <OptionPicker
          placeholder="Choose team…"
          trigger={
            <Button type="button" variant="outline" size="sm" aria-label="Team">
              {team.key}
            </Button>
          }
          options={teams.map((option) => ({
            value: option.id,
            label: `${option.name} (${option.key})`,
          }))}
          selected={(teamId) => teamId === values.teamId}
          onSelect={(teamId) => {
            const next = teams.find(({ id }) => id === teamId)!;
            set({ teamId, statusId: defaultStatus(next).id, cycleId: null });
          }}
        />
        <DialogTitle>New issue</DialogTitle>
      </DialogHeader>
      <input
        aria-label="Issue title"
        data-issue-title
        placeholder="Issue title"
        className={objectTitle}
        value={values.title}
        maxLength={255}
        onChange={(event) => set({ title: event.target.value })}
        onKeyDown={submitShortcut}
      />
      <div className="min-h-28">
        {renderDescription({
          initial: initial.description,
          onChange: (description) => set({ description }),
          onSubmit: submit,
        })}
      </div>
      <ButtonRow>
        <StatusPicker
          statuses={team.statuses}
          value={values.statusId}
          onChange={(statusId) => set({ statusId })}
        />
        <PriorityPicker value={values.priority} onChange={(priority) => set({ priority })} />
        <MemberPicker
          workspaceId={workspace.id}
          value={values.assigneeId}
          onChange={(assigneeId) => set({ assigneeId })}
          emptyLabel="Assignee"
          placeholder="Assign to…"
        />
        <LabelPicker
          workspaceId={workspace.id}
          value={values.labelIds}
          onChange={(labelIds) => set({ labelIds })}
        />
        <DateField
          label="Due date"
          value={values.dueDate}
          onChange={(dueDate) => set({ dueDate })}
        />
        <ProjectPicker
          workspaceId={workspace.id}
          value={values.projectId}
          onChange={(projectId) => set({ projectId })}
        />
        {team.cycleWeeks !== null && (
          <CyclePicker
            teamId={team.id}
            value={values.cycleId}
            onChange={(cycleId) => set({ cycleId })}
          />
        )}
      </ButtonRow>
      <DialogFooter className="items-center">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button type="submit" disabled={!values.title.trim()} loading={create.isPending} />
            }
          >
            Create issue
          </TooltipTrigger>
          <TooltipContent>
            Create issue <Kbd>{modifierKey}</Kbd>
            <Kbd>Enter</Kbd>
          </TooltipContent>
        </Tooltip>
      </DialogFooter>
    </form>
  );
}
