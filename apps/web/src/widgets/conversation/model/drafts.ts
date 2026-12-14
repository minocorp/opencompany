const prefix = 'opencompany:draft:';

export const draftKey = (channelId: string, threadId: string | null) =>
  `${prefix}${channelId}${threadId ? `:${threadId}` : ''}`;

export const readDraft = (key: string) => localStorage.getItem(key) ?? '';

export function writeDraft(key: string, markdown: string) {
  if (markdown) localStorage.setItem(key, markdown);
  else localStorage.removeItem(key);
}
