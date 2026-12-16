import { useCallback, useEffect, useState } from 'react';

function read(key: string) {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

export function usePersistedSet(key: string) {
  const [items, setItems] = useState(() => read(key));

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify([...items]));
  }, [key, items]);

  const toggle = useCallback((item: string) => {
    setItems((current) => {
      const next = new Set(current);
      if (!next.delete(item)) next.add(item);
      return next;
    });
  }, []);

  return { items, setItems, toggle };
}
