import { useCallback, useEffect, useState } from 'react';

const keyFor = (workspaceId: string) => `opencompany:expanded-pages:${workspaceId}`;

function read(workspaceId: string) {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(keyFor(workspaceId)) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

export function useExpandedPages(workspaceId: string) {
  const [expanded, setExpanded] = useState(() => read(workspaceId));

  useEffect(() => {
    localStorage.setItem(keyFor(workspaceId), JSON.stringify([...expanded]));
  }, [workspaceId, expanded]);

  const toggle = useCallback((documentId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(documentId)) next.add(documentId);
      return next;
    });
  }, []);

  const reveal = useCallback((documentIds: string[]) => {
    setExpanded((current) =>
      documentIds.every((id) => current.has(id)) ? current : new Set([...current, ...documentIds]),
    );
  }, []);

  return { expanded, toggle, reveal };
}
