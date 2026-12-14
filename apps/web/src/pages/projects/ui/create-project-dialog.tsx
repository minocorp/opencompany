import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { MemberPicker } from '@/entities/member';
import { ProjectIcon, projectStatuses, type ProjectStatus } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { DateField, OptionPicker } from '@/shared/ui';

type Values = {
  name: string;
  status: ProjectStatus;
  leadId: string | null;
  startDate: string | null;
  targetDate: string | null;
};

const initial: Values = {
  name: '',
  status: 'planned',
  leadId: null,
  startDate: null,
  targetDate: null,
};

export function CreateProjectDialog({
  workspace,
  open,
  onOpenChange,
}: {
  workspace: Workspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-xl"
        initialFocus={() => document.querySelector<HTMLElement>('[data-project-name]')}
      >
        {open && <CreateProjectForm workspace={workspace} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateProjectForm({ workspace, onDone }: { workspace: Workspace; onDone: () => void }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const set = (changes: Partial<Values>) => setValues((previous) => ({ ...previous, ...changes }));
  const status = projectStatuses.find(({ value }) => value === values.status)!;
  const create = useMutation(
    orpc.projects.create.mutationOptions({
      onSuccess: (project) => {
        onDone();
        void navigate({
          to: '/$workspace/project/$projectId',
          params: { workspace: workspace.slug, projectId: project.id },
        });
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const submit = () => {
    if (!values.name.trim() || create.isPending) return;
    create.mutate({ workspaceId: workspace.id, ...values });
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogTitle className="text-sm font-normal text-muted-foreground">New project</DialogTitle>
      <input
        aria-label="Project name"
        data-project-name
        placeholder="Project name"
        className="bg-transparent text-lg font-semibold outline-none placeholder:text-muted-foreground/60"
        value={values.name}
        maxLength={120}
        onChange={(event) => set({ name: event.target.value })}
      />
      <div className="flex flex-wrap items-center gap-1 [&>*]:w-auto">
        <OptionPicker
          placeholder="Set status…"
          trigger={
            <Button type="button" variant="ghost" size="sm" className="h-8 gap-2 px-2 font-normal">
              <ProjectIcon status={values.status} />
              {status.label}
            </Button>
          }
          options={projectStatuses.map(({ value, label }) => ({
            value,
            label,
            icon: <ProjectIcon status={value} />,
          }))}
          selected={(value) => value === values.status}
          onSelect={(value) => set({ status: value })}
        />
        <MemberPicker
          workspaceId={workspace.id}
          value={values.leadId}
          onChange={(leadId) => set({ leadId })}
          emptyLabel="Lead"
          placeholder="Choose a lead…"
        />
        <DateField
          label="Start date"
          value={values.startDate}
          onChange={(startDate) => set({ startDate })}
        />
        <DateField
          label="Target date"
          value={values.targetDate}
          onChange={(targetDate) => set({ targetDate })}
        />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!values.name.trim() || create.isPending}>
          Create project
        </Button>
      </DialogFooter>
    </form>
  );
}
