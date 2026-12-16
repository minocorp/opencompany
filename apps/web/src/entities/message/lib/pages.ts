type Item = { id: string };

export type PageOrder = 'newest-first' | 'oldest-first';

export const pageSizes = { channel: 50, thread: 100 };

export const nextCursor = (page: Item[], size: number) =>
  page.length >= size ? page.at(-1)?.id : undefined;

const goesBefore = (order: PageOrder, id: string, other: string) =>
  order === 'newest-first' ? id > other : id < other;

export function placeInPages<T extends Item>(
  pages: T[][],
  item: T,
  order: PageOrder,
  size: number,
): T[][] {
  const holder = pages.findIndex((page) => page.some(({ id }) => id === item.id));
  if (holder !== -1)
    return pages.with(
      holder,
      pages[holder]!.map((existing) => (existing.id === item.id ? item : existing)),
    );
  for (const [index, page] of pages.entries()) {
    const at = page.findIndex(({ id }) => goesBefore(order, item.id, id));
    if (at !== -1) return pages.with(index, page.toSpliced(at, 0, item));
  }
  const last = pages.at(-1);
  if (!last || nextCursor(last, size) !== undefined) return pages;
  return pages.with(-1, [...last, item]);
}
