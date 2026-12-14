import type { Member } from '../api/members.ts';

export type Status = NonNullable<Member['status']>;

export const avatarUrl = (userId: string, avatarId: string | null) =>
  avatarId ? `/avatars/${userId}/${avatarId}` : undefined;

export const currentStatus = (status: Status | null, now = new Date()) =>
  status && (!status.expiresAt || status.expiresAt > now) ? status : null;
