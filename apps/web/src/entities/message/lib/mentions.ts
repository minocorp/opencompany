export const mentionPattern = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi;

export function mentionedIds(body: string) {
  return [
    ...new Set(Array.from(body.matchAll(mentionPattern), (match) => match[1]!.toLowerCase())),
  ];
}

export function plainText(body: string, nameOf: (userId: string) => string) {
  return body.replaceAll(mentionPattern, (_, id: string) => `@${nameOf(id.toLowerCase())}`);
}

export function previewText(body: string, nameOf: (userId: string) => string) {
  return plainText(body, nameOf)
    .replaceAll(/\*\*|__|~~|`/g, '')
    .replaceAll(/^[#>\-*\s]+/gm, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
}
