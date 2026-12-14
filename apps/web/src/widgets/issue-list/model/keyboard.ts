import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { isTypingTarget } from '@/shared/lib';

const pickerKeys: Record<string, string> = { s: 'status', p: 'priority', a: 'assignee' };

type Selection = {
  select: (issueId: string, range: boolean) => void;
  clear: () => void;
  selecting: boolean;
};

export function useListKeyboard(list: RefObject<HTMLElement | null>, selection: Selection) {
  const latest = useRef(selection);
  useLayoutEffect(() => {
    latest.current = selection;
  });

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

      if (key === 'x' && active?.dataset['issueRow']) {
        event.preventDefault();
        latest.current.select(active.dataset['issueRow'], event.shiftKey);
        return;
      }
      if (event.key === 'Escape' && latest.current.selecting) {
        event.preventDefault();
        latest.current.clear();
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
