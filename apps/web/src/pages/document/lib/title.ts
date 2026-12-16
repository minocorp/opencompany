export function titleToSave(draft: string, saved: string) {
  const title = draft.trim();
  return title === saved ? null : title;
}
