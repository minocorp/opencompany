import type { ReactNode } from 'react';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { formatDate } from '@/shared/lib';

type Key = { id: string; name: string; preview: string; createdAt: Date; lastUsedAt: Date | null };

export function KeyRows<K extends Key>({
  keys,
  showLastUsed,
  action,
}: {
  keys: K[];
  showLastUsed?: boolean;
  action: (key: K) => ReactNode;
}) {
  return (
    <>
      {keys.length === 0 && <p className="p-4 text-sm text-muted-foreground">No keys yet.</p>}
      {keys.map((key) => (
        <Item key={key.id} size="sm">
          <ItemContent>
            <ItemTitle>{key.name}</ItemTitle>
            <ItemDescription>
              <span className="font-mono">{key.preview}</span> · created {formatDate(key.createdAt)}
              {showLastUsed && key.lastUsedAt && ` · last used ${formatDate(key.lastUsedAt)}`}
            </ItemDescription>
          </ItemContent>
          <ItemActions>{action(key)}</ItemActions>
        </Item>
      ))}
    </>
  );
}
