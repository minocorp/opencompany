import { createPortal } from 'react-dom';
import { useMenu, type MenuStore } from '../model/menu-store.ts';
import { SuggestionGroup, SuggestionList, SuggestionOption } from './suggestion-list.tsx';

const menuHeight = 320;

export function SuggestionMenu({ store, label }: { store: MenuStore; label: string }) {
  const menu = useMenu(store);
  if (!menu?.rect) return null;

  const below = menu.rect.bottom + menuHeight + 8 < window.innerHeight;
  const style = {
    left: Math.min(menu.rect.left, window.innerWidth - 296),
    ...(below ? { top: menu.rect.bottom + 6 } : { bottom: window.innerHeight - menu.rect.top + 6 }),
  };
  const sections = menu.items.reduce<{ name: string; positions: number[] }[]>(
    (groups, item, position) => {
      const last = groups.at(-1);
      if (last?.name === item.section) last.positions.push(position);
      else groups.push({ name: item.section, positions: [position] });
      return groups;
    },
    [],
  );

  return createPortal(
    <SuggestionList
      label={label}
      empty={menu.items.length === 0 ? 'No results' : undefined}
      style={style}
      className="fixed z-50 w-72"
    >
      {sections.map(({ name, positions }) => (
        <SuggestionGroup key={name} label={name}>
          {positions.map((position) => {
            const item = menu.items[position]!;
            const Icon = item.icon;
            return (
              <SuggestionOption
                key={`${item.section}:${item.key}`}
                selected={position === menu.index}
                onHover={() => store.set({ ...menu, index: position })}
                onSelect={() => menu.choose(item)}
              >
                {Icon ? <Icon className="size-4 shrink-0 text-muted-foreground" /> : item.leading}
                <span className="truncate">{item.label}</span>
                {item.hint && (
                  <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                    {item.hint}
                  </span>
                )}
              </SuggestionOption>
            );
          })}
        </SuggestionGroup>
      ))}
    </SuggestionList>,
    document.body,
  );
}
