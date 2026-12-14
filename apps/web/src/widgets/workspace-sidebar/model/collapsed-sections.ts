import { useCallback, useEffect, useState } from 'react';

const key = 'opencompany:collapsed-sections';

function read() {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

export function useCollapsedSections() {
  const [collapsed, setCollapsed] = useState(read);

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify([...collapsed]));
  }, [collapsed]);

  const toggle = useCallback((section: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(section)) next.add(section);
      return next;
    });
  }, []);

  return { collapsed, toggle };
}
