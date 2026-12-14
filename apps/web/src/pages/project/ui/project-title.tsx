import { useState } from 'react';
import { useUpdateProject, type Project } from '@/entities/project';

export function ProjectTitle({ project }: { project: Project }) {
  const update = useUpdateProject();
  const [draft, setDraft] = useState(project.name);
  const [synced, setSynced] = useState(project.name);
  if (synced !== project.name) {
    setSynced(project.name);
    setDraft(project.name);
  }
  const save = () => {
    const name = draft.trim();
    if (!name) setDraft(project.name);
    else if (name !== project.name) update(project, { name });
  };
  return (
    <textarea
      aria-label="Project name"
      rows={1}
      maxLength={120}
      className="field-sizing-content w-full resize-none bg-transparent text-2xl font-semibold outline-none"
      value={draft}
      onChange={(event) => setDraft(event.target.value.replaceAll('\n', ''))}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          setDraft(project.name);
          event.currentTarget.blur();
        }
      }}
    />
  );
}
