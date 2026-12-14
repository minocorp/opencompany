import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Kbd } from '@opencompany/ui/components/kbd';
import { Textarea } from '@opencompany/ui/components/textarea';
import {
  DueDatePicker,
  LabelPicker,
  PriorityPicker,
  StatusPicker,
  teamsQuery,
  type Team,
} from '@/entities/issue';
import { MemberPicker } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { modifierKey } from '@/shared/lib';
import { OptionPicker } from '@/shared/ui';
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
};

function initialValues(draft: IssueDraft, teams: Team[]): Values | null {
  const team = teams.find(({ id }) => id === draft.teamId) ?? teams[0];
  if (!team) return null;
  const todo = team.statuses.find(({ category }) => category === 'unstarted') ?? team.statuses[0]!;
  return {
    teamId: team.id,
    statusId: draft.statusId ?? todo.id,
    title: draft.title ?? '',
    description: draft.description ?? '',
    priority: 0,
    assigneeId: draft.assigneeId ?? null,
    labelIds: [],
    dueDate: null,
    parentId: draft.parentId ?? null,
  };
}

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export function CreateIssueHost({ workspace }: { workspace: Workspace }) {
  const draft = useIssueDraft();
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));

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

  const values = draft && initialValues(draft, teams);
  return (
    <Dialog open={Boolean(values)} onOpenChange={(open) => !open && closeCreateIssue()}>
      <DialogContent
        className="sm:max-w-2xl"
        initialFocus={() => document.querySelector<HTMLElement>('[data-issue-title]')}
      >
        {values && <CreateIssueForm workspace={workspace} teams={teams} initial={values} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateIssueForm({
  workspace,
  teams,
  initial,
}: {
  workspace: Workspace;
  teams: Team[];
  initial: Values;
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const set = (changes: Partial<Values>) => setValues((previous) => ({ ...previous, ...changes }));
  const team = teams.find(({ id }) => id === values.teamId)!;
  const create = useMutation(
    orpc.issues.create.mutationOptions({
      onSuccess: (issue) => {
        closeCreateIssue();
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
      onError: (error) => toast.error(errorMessage(error)),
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
      <div className="flex items-center gap-2 text-sm">
        <OptionPicker
          placeholder="Choose team…"
          trigger={
            <Button type="button" variant="outline" size="sm">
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
            const todo =
              next.statuses.find(({ category }) => category === 'unstarted') ?? next.statuses[0]!;
            set({ teamId, statusId: todo.id });
          }}
        />
        <DialogTitle className="text-sm font-normal text-muted-foreground">New issue</DialogTitle>
      </div>
      <input
        aria-label="Issue title"
        data-issue-title
        placeholder="Issue title"
        className="bg-transparent text-lg font-semibold outline-none placeholder:text-muted-foreground/60"
        value={values.title}
        maxLength={255}
        onChange={(event) => set({ title: event.target.value })}
        onKeyDown={submitShortcut}
      />
      <Textarea
        aria-label="Description"
        placeholder="Add a description… (Markdown supported)"
        className="min-h-28 resize-y border-none px-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
        value={values.description}
        onChange={(event) => set({ description: event.target.value })}
        onKeyDown={submitShortcut}
      />
      <div className="flex flex-wrap items-center gap-1 [&>*]:w-auto">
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
        <DueDatePicker value={values.dueDate} onChange={(dueDate) => set({ dueDate })} />
      </div>
      <DialogFooter className="items-center">
        <span className="mr-auto hidden text-xs text-muted-foreground sm:inline">
          <Kbd>{modifierKey}</Kbd> <Kbd>Enter</Kbd> to create
        </span>
        <Button type="submit" disabled={!values.title.trim() || create.isPending}>
          Create issue
        </Button>
      </DialogFooter>
    </form>
  );
}
