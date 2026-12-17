import { useRef, useState } from 'react';
import { objectTitle } from './layout.tsx';

/** A title edited in place. Enter or leaving the field saves; Escape puts the old title back. */
export function EditableTitle({
  value,
  label,
  maxLength,
  onSave,
}: {
  value: string;
  label: string;
  maxLength: number;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  const cancelled = useRef(false);
  if (synced !== value) {
    setSynced(value);
    setDraft(value);
  }
  const save = () => {
    const next = draft.trim();
    if (cancelled.current || !next) setDraft(value);
    else if (next !== value) onSave(next);
    cancelled.current = false;
  };
  return (
    <textarea
      aria-label={label}
      rows={1}
      maxLength={maxLength}
      className={objectTitle}
      value={draft}
      onChange={(event) => setDraft(event.target.value.replaceAll('\n', ''))}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}
