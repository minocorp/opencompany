const prefix = 'opencompany:draft:';

export const draftKey = (viewerId: string, channelId: string, threadId: string | null) =>
  `${prefix}${viewerId}:${channelId}${threadId ? `:${threadId}` : ''}`;

export function readDraft(key: string) {
  return localStorage.getItem(key) ?? '';
}

export function writeDraft(key: string, markdown: string) {
  if (markdown) localStorage.setItem(key, markdown);
  else localStorage.removeItem(key);
}
