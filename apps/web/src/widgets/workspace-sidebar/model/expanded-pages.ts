import { useCallback } from 'react';
import { usePersistedSet } from './persisted-set.ts';

export function useExpandedPages(workspaceId: string) {
  const {
    items: expanded,
    setItems: setExpanded,
    toggle,
  } = usePersistedSet(`opencompany:expanded-pages:${workspaceId}`);

  const reveal = useCallback(
    (documentIds: string[]) => {
      setExpanded((current) =>
        documentIds.every((id) => current.has(id))
          ? current
          : new Set([...current, ...documentIds]),
      );
    },
    [setExpanded],
  );

  return { expanded, toggle, reveal };
}
