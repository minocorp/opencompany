import type { Media, MediaEvent, Permissions } from '../modules/calls/media.ts';

export function createFakeMedia() {
  const rooms = new Map<string, Set<string>>();
  const notifications: { callId: string; topic: string }[] = [];
  const tokens: { callId: string; userId: string; permissions: Permissions | null }[] = [];
  const permits: { callId: string; userId: string; permissions: Permissions }[] = [];
  const media: Media = {
    url: 'http://media.test',
    async open(callId) {
      rooms.set(callId, new Set());
    },
    async token(callId, user, permissions) {
      tokens.push({ callId, userId: user.id, permissions: permissions ?? null });
      return `${callId}:${user.id}`;
    },
    async permit(callId, userId, permissions) {
      permits.push({ callId, userId, permissions });
    },
    async remove(callId, userId) {
      rooms.get(callId)?.delete(userId);
    },
    async inspect(callIds) {
      return new Map(
        callIds.flatMap((id) => {
          const present = rooms.get(id);
          return present ? [[id, [...present]] as const] : [];
        }),
      );
    },
    async close(callId) {
      rooms.delete(callId);
    },
    async notify(callId, topic) {
      notifications.push({ callId, topic });
    },
    async receive(body, authorization) {
      if (authorization !== 'signed') throw new Error('Unsigned webhook');
      return JSON.parse(body) as MediaEvent;
    },
  };
  return { media, rooms, notifications, tokens, permits };
}
