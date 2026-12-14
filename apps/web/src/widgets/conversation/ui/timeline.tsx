import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { VList, type VListHandle } from 'virtua';
import { formatDay } from '@/shared/lib';
import type { Row } from '../lib/rows.ts';

export function Timeline({
  rows,
  intro,
  hasOlder,
  loadingOlder,
  loadOlder,
  onBottomChange,
  renderMessage,
}: {
  rows: Row[];
  intro: ReactNode;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  onBottomChange: (atBottom: boolean) => void;
  renderMessage: (row: Extract<Row, { kind: 'message' }>) => ReactNode;
}) {
  const list = useRef<VListHandle>(null);
  const stuck = useRef(true);
  const first = rows[0]?.key;
  const last = rows.at(-1);
  const [edges, setEdges] = useState({ first, last: last?.key, shift: false });
  if (edges.first !== first || edges.last !== last?.key) {
    setEdges({ first, last: last?.key, shift: edges.first !== first && edges.last === last?.key });
  }

  useLayoutEffect(() => {
    const own = last?.kind === 'message' && last.delivery === 'pending';
    if ((stuck.current || own) && rows.length > 0) {
      list.current?.scrollToIndex(rows.length - 1, { align: 'end' });
    }
  }, [rows.length, last]);

  return (
    <VList
      ref={list}
      data={rows}
      shift={edges.shift}
      className="flex-1 pb-2"
      onScroll={(offset) => {
        const handle = list.current;
        if (!handle) return;
        const atBottom = offset + handle.viewportSize >= handle.scrollSize - 32;
        if (atBottom !== stuck.current) {
          stuck.current = atBottom;
          onBottomChange(atBottom);
        }
        if (offset < 400 && hasOlder && !loadingOlder) loadOlder();
      }}
    >
      {(row) => {
        if (row.kind === 'intro') return <div key={row.key}>{intro}</div>;
        if (row.kind === 'day') {
          return (
            <div key={row.key} className="flex items-center gap-3 px-4 pt-4 pb-1">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs font-medium text-muted-foreground">
                {formatDay(row.date)}
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>
          );
        }
        return <div key={row.key}>{renderMessage(row)}</div>;
      }}
    </VList>
  );
}
