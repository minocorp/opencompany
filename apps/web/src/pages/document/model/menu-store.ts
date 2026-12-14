import type { Editor, Range } from '@tiptap/core';
import type { ComponentType, ReactNode } from 'react';
import { useSyncExternalStore } from 'react';

export type MenuItem = {
  key: string;
  label: string;
  section: string;
  icon?: ComponentType<{ className?: string }> | undefined;
  leading?: ReactNode;
  hint?: string | undefined;
  run: (editor: Editor, range: Range) => void;
};

export type MenuState = {
  items: MenuItem[];
  index: number;
  rect: DOMRect | null;
  choose: (item: MenuItem) => void;
};

export class MenuStore {
  private state: MenuState | null = null;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly current = () => this.state;

  set(state: MenuState | null) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  keyDown(event: KeyboardEvent) {
    const state = this.state;
    if (!state) return false;
    const count = state.items.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (count > 0) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        this.set({ ...state, index: (state.index + step + count) % count });
      }
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      const item = state.items[state.index];
      if (!item) return false;
      state.choose(item);
      return true;
    }
    if (event.key === 'Escape') {
      this.set(null);
      return true;
    }
    return false;
  }
}

export const useMenu = (store: MenuStore) =>
  useSyncExternalStore(store.subscribe, store.current, store.current);
