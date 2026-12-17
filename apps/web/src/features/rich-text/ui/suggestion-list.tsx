import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@opencompany/ui/lib/utils';

const surface =
  'max-h-72 overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-popover-foreground shadow-popover';

/**
 * The floating list of choices under a composer or editor: slash commands, mentions, links.
 * Focus stays in the editor, so the rows are options of a listbox, not buttons. With `empty`
 * it shows that text instead.
 */
export function SuggestionList({
  label,
  empty,
  className,
  style,
  children,
}: {
  label: string;
  empty?: string | undefined;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  if (empty)
    return (
      <div className={cn(surface, className)} style={style}>
        <p className="px-2 py-1 text-sm text-muted-foreground">{empty}</p>
      </div>
    );
  return (
    <div role="listbox" aria-label={label} className={cn(surface, className)} style={style}>
      {children}
    </div>
  );
}

export function SuggestionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p aria-hidden className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
        {label}
      </p>
      {children}
    </div>
  );
}

/** A 28px row. The selected one scrolls into view when the keyboard moves to it. */
export function SuggestionOption({
  selected,
  onHover,
  onSelect,
  children,
}: {
  selected: boolean;
  onHover: () => void;
  onSelect: () => void;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return (
    <div
      ref={row}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      className={cn(
        'flex h-7 cursor-default items-center gap-2 rounded-md px-2 text-sm',
        selected && 'bg-accent text-accent-foreground',
      )}
      onMouseMove={onHover}
      onMouseDown={(event) => {
        event.preventDefault();
        onSelect();
      }}
    >
      {children}
    </div>
  );
}
