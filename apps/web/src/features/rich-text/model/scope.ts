import { createContext, useContext } from 'react';

export type RichTextScope = { workspace: { id: string; slug: string }; viewerId: string };

export const RichTextScopeContext = createContext<RichTextScope | null>(null);

export function useRichTextScope() {
  const scope = useContext(RichTextScopeContext);
  if (!scope) throw new Error('Rich text needs a RichTextContent around it');
  return scope;
}
