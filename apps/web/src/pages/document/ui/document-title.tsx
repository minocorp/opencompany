import { useEffect, useRef, useState } from 'react';
import type { DocumentSummary } from '@/entities/document';
import { useUpdateDocument } from '@/features/manage-document';
import { objectTitle } from '@/shared/ui';
import { titleToSave } from '../lib/title.ts';

const typingDelay = 600;

export function DocumentTitle({
  document,
  onEnter,
}: {
  document: DocumentSummary;
  onEnter: () => void;
}) {
  const update = useUpdateDocument();
  const [draft, setDraft] = useState(document.title);
  const [synced, setSynced] = useState(document.title);
  const [editing, setEditing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const changed = useRef(false);
  if (synced !== document.title && !editing) {
    setSynced(document.title);
    setDraft(document.title);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  const save = (value: string) => {
    clearTimeout(timer.current);
    changed.current = false;
    const title = titleToSave(value, document.title);
    if (title !== null) update(document, { title });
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
          setDraft(document.title);
          setSynced(document.title);
          return;
        }
        save(draft);
        setSynced(document.title);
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
