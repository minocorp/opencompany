import { createStore } from '@/shared/lib';

const open = createStore(false);

export const setShortcutsOpen = open.set;

export const openShortcuts = () => setShortcutsOpen(true);

export const useShortcutsOpen = open.useValue;
