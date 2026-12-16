import { useCallback, useEffect, useState } from 'react';

type Stored = { key: string; items: Set<string> };

function read(key: string) {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

export const storedFor = (current: Stored, key: string, load: (key: string) => Set<string>) =>
  current.key === key ? current : { key, items: load(key) };

export function usePersistedSet(key: string) {
  const [stored, setStored] = useState<Stored>(() => ({ key, items: read(key) }));
  const current = storedFor(stored, key, read);
  if (current !== stored) setStored(current);

  useEffect(() => {
    localStorage.setItem(stored.key, JSON.stringify([...stored.items]));
  }, [stored]);

  const setItems = useCallback(
    (update: (items: Set<string>) => Set<string>) =>
      setStored((previous) => {
        const items = update(previous.items);
        return items === previous.items ? previous : { key: previous.key, items };
      }),
    [],
  );

  const toggle = useCallback(
    (item: string) =>
      setItems((items) => {
        const next = new Set(items);
        if (!next.delete(item)) next.add(item);
        return next;
      }),
    [setItems],
  );

  return { items: current.items, setItems, toggle };
}
