import { useEffect } from 'react';
import { desktop } from './desktop.ts';

const product = 'opencompany';
let page = product;
let badge = 0;

function render() {
  document.title = badge > 0 ? `(${badge}) ${page}` : page;
  desktop?.setBadge?.(badge);
}

export function useDocumentTitle(...parts: (string | false | null | undefined)[]) {
  const title = parts.filter(Boolean).join(' · ') || product;
  useEffect(() => {
    page = title;
    render();
  }, [title]);
}

export function useTitleBadge(count: number) {
  useEffect(() => {
    badge = count;
    render();
    return () => {
      badge = 0;
      render();
    };
  }, [count]);
}
