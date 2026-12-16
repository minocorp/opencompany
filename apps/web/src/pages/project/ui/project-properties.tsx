import { Button } from '@opencompany/ui/components/button';
import { MemberPicker, unknownPerson, useMembers } from '@/entities/member';
import {
  HealthBadge,
  ProjectIcon,
  projectStatuses,
  statusOf,
  useUpdateProject,
  type Project,
} from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { formatDate } from '@/shared/lib';
import { DateField, OptionPicker, Property, propertyButton } from '@/shared/ui';

export function ProjectProperties({
  project,
  workspace,
}: {
  project: Project;
  workspace: Workspace;
}) {
  const update = useUpdateProject();
  const members = useMembers(workspace.id);
  const creator = project.creatorId ? members.byId.get(project.creatorId) : undefined;
  return (
    <div className="grid gap-1 text-sm">
      <Property label="Status">
        <OptionPicker
          placeholder="Change status…"
          trigger={
            <Button variant="ghost" size="sm" className={propertyButton}>
              <ProjectIcon status={project.status} />
              {statusOf(project.status).label}
            </Button>
          }
          options={projectStatuses.map(({ value, label }) => ({
            value,
            label,
            icon: <ProjectIcon status={value} />,
          }))}
          selected={(status) => status === project.status}
          onSelect={(status) => update(project, { status })}
        />
      </Property>
      <Property label="Health">
        {project.health ? (
          <HealthBadge health={project.health} className="h-8 gap-2 px-2 text-sm font-normal" />
        ) : (
          <p className="flex h-8 items-center px-2 text-muted-foreground">No updates yet</p>
        )}
      </Property>
      <Property label="Lead">
        <MemberPicker
          workspaceId={workspace.id}
          value={project.leadId}
          onChange={(leadId) => update(project, { leadId })}
          emptyLabel="No lead"
          placeholder="Choose a lead…"
        />
      </Property>
      <Property label="Start date">
        <DateField
          label="Start date"
          value={project.startDate}
          onChange={(startDate) => update(project, { startDate })}
        />
      </Property>
      <Property label="Target date">
        <DateField
          label="Target date"
          value={project.targetDate}
          onChange={(targetDate) => update(project, { targetDate })}
        />
      </Property>
      <p className="mt-3 text-xs text-muted-foreground">
        Created by {creator?.name ?? unknownPerson} on {formatDate(project.createdAt)}
      </p>
    </div>
  );
}
