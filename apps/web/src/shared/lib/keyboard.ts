import { useSyncExternalStore } from 'react';

export const modifierKey = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl ';

export function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

let held = false;
const listeners = new Set<() => void>();

function update(next: boolean) {
  if (held === next) return;
  held = next;
  for (const listener of listeners) listener();
}

const track = (event: KeyboardEvent) => update(event.shiftKey);
const release = () => update(false);

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    window.addEventListener('keydown', track);
    window.addEventListener('keyup', track);
    window.addEventListener('blur', release);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener('keydown', track);
    window.removeEventListener('keyup', track);
    window.removeEventListener('blur', release);
    held = false;
  };
}

export const useShiftHeld = () =>
  useSyncExternalStore(
    subscribe,
    () => held,
    () => false,
  );
