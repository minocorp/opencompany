import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Item, ItemContent, ItemDescription, ItemTitle } from '@opencompany/ui/components/item';
import { formatDate } from '@/shared/lib';
import { RowActions, RowsState } from './section.tsx';

type Key = { id: string; name: string; preview: string; createdAt: Date; lastUsedAt: Date | null };

export function KeyRows<K extends Key>({
  query,
  showLastUsed,
  action,
}: {
  query: UseQueryResult<K[]>;
  showLastUsed?: boolean;
  action: (key: K) => ReactNode;
}) {
  const keys = query.data ?? [];
  return (
    <>
      <RowsState query={query} count={keys.length} empty="No keys yet." />
      {keys.map((key) => (
        <Item key={key.id} render={<li />}>
          <ItemContent>
            <ItemTitle>{key.name}</ItemTitle>
            <ItemDescription>
              <span className="font-mono">{key.preview}</span> · created {formatDate(key.createdAt)}
              {showLastUsed && key.lastUsedAt && ` · last used ${formatDate(key.lastUsedAt)}`}
            </ItemDescription>
          </ItemContent>
          <RowActions>{action(key)}</RowActions>
        </Item>
      ))}
    </>
  );
}
