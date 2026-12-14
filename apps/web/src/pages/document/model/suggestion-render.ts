import type { Editor, Range } from '@tiptap/core';
import type { SuggestionOptions, SuggestionProps } from '@tiptap/suggestion';
import type { MenuItem, MenuStore } from './menu-store.ts';

export function renderInto(store: MenuStore): NonNullable<SuggestionOptions<MenuItem>['render']> {
  const show = (props: SuggestionProps<MenuItem>) =>
    store.set({
      items: props.items,
      index: 0,
      rect: props.clientRect?.() ?? null,
      choose: (item) => props.command(item),
    });
  return () => ({
    onStart: show,
    onUpdate: show,
    onExit: () => store.set(null),
    onKeyDown: ({ event }) => store.keyDown(event),
  });
}

export const runItem = ({
  editor,
  range,
  props,
}: {
  editor: Editor;
  range: Range;
  props: MenuItem;
}) => props.run(editor, range);
