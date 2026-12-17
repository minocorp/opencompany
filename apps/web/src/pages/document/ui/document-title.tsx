import { useEffect, useRef, useState } from 'react';
import type { DocumentSummary } from '@/entities/document';
import { useUpdateDocument } from '@/features/manage-document';
import { objectTitle } from '@/shared/ui';
import { titleToSave } from '../lib/title.ts';

const typingDelay = 600;

export function DocumentTitle({ page, onEnter }: { page: DocumentSummary; onEnter: () => void }) {
  const update = useUpdateDocument();
  const [draft, setDraft] = useState(page.title);
  const [synced, setSynced] = useState(page.title);
  const [editing, setEditing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const changed = useRef(false);
  if (synced !== page.title && !editing) {
    setSynced(page.title);
    setDraft(page.title);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  const save = (value: string) => {
    clearTimeout(timer.current);
    changed.current = false;
    const title = titleToSave(value, page.title);
    if (title !== null) update(page, { title });
  };

  return (
    <textarea
      aria-label="Page title"
      placeholder="Untitled"
      rows={1}
      maxLength={200}
      className={objectTitle}
      value={draft}
      onFocus={() => setEditing(true)}
      onBlur={() => {
        setEditing(false);
        clearTimeout(timer.current);
        if (!changed.current) {
          // Nothing new to save, so show the saved title (a failed save rolled back).
          setDraft(page.title);
          setSynced(page.title);
          return;
        }
        save(draft);
        setSynced(page.title);
      }}
      onChange={(event) => {
        const value = event.target.value.replaceAll('\n', '');
        changed.current = true;
        setDraft(value);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => save(value), typingDelay);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onEnter();
        }
      }}
    />
  );
}
