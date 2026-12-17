import { ArrowDownIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { VList, type VListHandle } from 'virtua';
import { Button } from '@opencompany/ui/components/button';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import { formatDay } from '@/shared/lib';
import { contentColumn } from '@/shared/ui';
import type { Row } from '../lib/rows.ts';

const bottomTolerance = 32;

export function Timeline({
  rows,
  intro,
  hasOlder,
  loadingOlder,
  loadOlder,
  onBottomChange,
  renderMessage,
  anchor = 'bottom',
  footer,
  inset = false,
  newCount = 0,
  focusKey,
}: {
  rows: Row[];
  intro: ReactNode;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  onBottomChange?: (atBottom: boolean) => void;
  renderMessage: (row: Extract<Row, { kind: 'message' }>) => ReactNode;
  anchor?: 'bottom' | 'top';
  footer?: ReactNode;
  inset?: boolean;
  newCount?: number;
  focusKey?: string | undefined;
}) {
  const list = useRef<VListHandle>(null);
  const stuck = useRef(anchor === 'bottom');
  const opened = useRef(false);
  const [atBottom, setAtBottom] = useState(true);
  const items: (Row | { kind: 'footer'; key: string })[] = footer
    ? [...rows, { kind: 'footer', key: 'footer' }]
    : rows;
  const first = rows[0]?.key;
  const last = rows.at(-1);
  const [edges, setEdges] = useState({ first, last: last?.key, shift: false });
  if (edges.first !== first || edges.last !== last?.key) {
    setEdges({ first, last: last?.key, shift: edges.first !== first && edges.last === last?.key });
  }

  const follow = (bottom: boolean) => {
    if (bottom === stuck.current) return;
    stuck.current = bottom;
    setAtBottom(bottom);
    onBottomChange?.(bottom);
  };

  const unreadIndex = rows.findIndex((row) => row.kind === 'unread');
  useLayoutEffect(() => {
    if (rows.length === 0) return;
    if (!opened.current && anchor === 'bottom') {
      opened.current = true;
      if (unreadIndex >= 0) {
        list.current?.scrollToIndex(unreadIndex, { align: 'start', offset: -48 });
        return;
      }
    }
    const own = last?.kind === 'message' && last.delivery === 'pending';
    if (stuck.current || own) list.current?.scrollToIndex(items.length - 1, { align: 'end' });
  }, [rows.length, items.length, last, anchor, unreadIndex]);

  const focused = useRef<string | undefined>(undefined);
  const focusIndex = focusKey ? items.findIndex((row) => row.key === focusKey) : -1;
  useLayoutEffect(() => {
    if (focusIndex < 0 || focused.current === focusKey) return;
    focused.current = focusKey;
    opened.current = true;
    stuck.current = false;
    list.current?.scrollToIndex(focusIndex, { align: 'center' });
  }, [focusIndex, focusKey]);

  const jumpToLatest = () => {
    list.current?.scrollToIndex(items.length - 1, { align: 'end', smooth: true });
  };

  const frame = inset ? 'mx-auto w-full max-w-3xl md:px-4' : undefined;
  const line = inset ? contentColumn : 'px-4';

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <VList
        ref={list}
        data={items}
        shift={edges.shift}
        className="flex-1 pb-2"
        onScroll={(offset) => {
          const handle = list.current;
          if (!handle) return;
          follow(offset + handle.viewportSize >= handle.scrollSize - bottomTolerance);
          if (offset < 400 && hasOlder && !loadingOlder) loadOlder();
        }}
      >
        {(row) => {
          if (row.kind === 'intro') return <div className={frame}>{intro}</div>;
          if (row.kind === 'footer') return <div className={frame}>{footer}</div>;
          if (row.kind === 'activity')
            return row.bare ? (
              <div className={frame}>{row.content}</div>
            ) : (
              <div className={cn('py-1.5', line)}>{row.content}</div>
            );
          if (row.kind === 'unread')
            return (
              <p className={cn('pt-3 pb-1 text-xs font-medium text-destructive', line)}>
                New messages
              </p>
            );
          if (row.kind === 'day')
            return (
              <p className={cn('pt-4 pb-1 text-xs font-medium text-muted-foreground', line)}>
                {formatDay(row.date)}
              </p>
            );
          return <div className={frame}>{renderMessage(row)}</div>;
        }}
      </VList>
      {loadingOlder && (
        <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center">
          <Spinner />
        </div>
      )}
      {anchor === 'bottom' && !atBottom && (
        <Button
          size="sm"
          variant="secondary"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-popover"
          onClick={jumpToLatest}
        >
          <ArrowDownIcon />
          {newCount > 0
            ? `${newCount > 99 ? '99+' : newCount} new ${newCount === 1 ? 'message' : 'messages'}`
            : 'Jump to latest'}
        </Button>
      )}
    </div>
  );
}
