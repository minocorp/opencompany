import { useState } from 'react';
import { useUpdateIssue, type Issue } from '@/entities/issue';
import { objectTitle } from '@/shared/ui';

export function IssueTitle({ issue }: { issue: Issue }) {
  const update = useUpdateIssue();
  const [draft, setDraft] = useState(issue.title);
  const [synced, setSynced] = useState(issue.title);
  if (synced !== issue.title) {
    setSynced(issue.title);
    setDraft(issue.title);
  }
  const save = () => {
    const title = draft.trim();
    if (!title) setDraft(issue.title);
    else if (title !== issue.title) update(issue, { title });
  };
  return (
    <textarea
      aria-label="Issue title"
      rows={1}
      maxLength={255}
      className={objectTitle}
      value={draft}
      onChange={(event) => setDraft(event.target.value.replaceAll('\n', ''))}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          setDraft(issue.title);
          event.currentTarget.blur();
        }
      }}
    />
  );
}
