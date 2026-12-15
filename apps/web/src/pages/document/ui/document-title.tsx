import { useEffect, useState } from 'react';
import type { DocumentSummary } from '@/entities/document';
import { useUpdateDocument } from '@/features/manage-document';
import { objectTitle } from '@/shared/ui';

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
  if (synced !== document.title && !editing) {
    setSynced(document.title);
    setDraft(document.title);
  }

  useEffect(() => {
    if (draft === document.title) return;
    const timer = setTimeout(() => update(document, { title: draft.trim() }), typingDelay);
    return () => clearTimeout(timer);
  }, [draft, document, update]);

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
        if (draft.trim() !== document.title) update(document, { title: draft.trim() });
      }}
      onChange={(event) => setDraft(event.target.value.replaceAll('\n', ''))}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onEnter();
        }
      }}
    />
  );
}
