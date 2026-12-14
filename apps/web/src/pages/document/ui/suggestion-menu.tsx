import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@opencompany/ui/lib/utils';
import { useMenu, type MenuStore } from '../model/menu-store.ts';

const menuHeight = 320;

export function SuggestionMenu({ store, label }: { store: MenuStore; label: string }) {
  const menu = useMenu(store);
  const list = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [menu?.index]);

  if (!menu?.rect) return null;
  const below = menu.rect.bottom + menuHeight + 8 < window.innerHeight;
  const style = {
    left: Math.min(menu.rect.left, window.innerWidth - 296),
    ...(below ? { top: menu.rect.bottom + 6 } : { bottom: window.innerHeight - menu.rect.top + 6 }),
  };

  return createPortal(
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      style={style}
      className="fixed z-50 max-h-80 w-72 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {menu.items.length === 0 && (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">No results</p>
      )}
      {menu.items.map((item, position) => {
        const heading = item.section !== menu.items[position - 1]?.section;
        const Icon = item.icon;
        return (
          <div key={`${item.section}:${item.key}`}>
            {heading && (
              <p className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                {item.section}
              </p>
            )}
            <div
              role="option"
              aria-selected={position === menu.index}
              tabIndex={-1}
              className={cn(
                'flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                position === menu.index && 'bg-accent text-accent-foreground',
              )}
              onMouseEnter={() => store.set({ ...menu, index: position })}
              onMouseDown={(event) => {
                event.preventDefault();
                menu.choose(item);
              }}
            >
              {Icon ? <Icon className="size-4 shrink-0 text-muted-foreground" /> : item.leading}
              <span className="truncate">{item.label}</span>
              {item.hint && (
                <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                  {item.hint}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
