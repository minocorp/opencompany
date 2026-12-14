import { useEffect, type RefObject } from 'react';

const pickerKeys: Record<string, string> = { s: 'status', p: 'priority', a: 'assignee' };

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export function useListKeyboard(list: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const root = list.current;
      if (!root || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')) return;

      const rows = [...root.querySelectorAll<HTMLElement>('[data-issue-row]')];
      const active = document.activeElement?.closest<HTMLElement>('[data-issue-row]');
      const index = active ? rows.indexOf(active) : -1;
      const key = event.key.toLowerCase();
      const step =
        key === 'j' || event.key === 'ArrowDown'
          ? 1
          : key === 'k' || event.key === 'ArrowUp'
            ? -1
            : 0;

      if (step !== 0) {
        if (index === -1 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) return;
        const next = rows[index === -1 ? 0 : Math.min(Math.max(index + step, 0), rows.length - 1)];
        if (!next) return;
        event.preventDefault();
        next.querySelector<HTMLElement>('a')?.focus();
        next.scrollIntoView({ block: 'nearest' });
        return;
      }

      const picker = pickerKeys[key];
      if (picker && active) {
        event.preventDefault();
        active.querySelector<HTMLElement>(`[data-picker="${picker}"] button`)?.click();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [list]);
}
