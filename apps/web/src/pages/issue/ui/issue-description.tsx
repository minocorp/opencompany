import { useUpdateIssue, type Issue } from '@/entities/issue';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { AutosaveRichText } from '@/features/rich-text';

export function IssueDescription({
  issue,
  workspace,
  viewer,
}: {
  issue: Issue;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const update = useUpdateIssue();
  return (
    <AutosaveRichText
      documentKey={issue.id}
      value={issue.description}
      onSave={(description) => update(issue, { description })}
      workspace={workspace}
      viewerId={viewer.id}
      label="Description"
      placeholder="Add a description…"
    />
  );
}
