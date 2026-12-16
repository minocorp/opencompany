import type { Member } from '../api/members.ts';

export type Status = NonNullable<Member['status']>;

export const avatarUrl = (userId: string, avatarId: string | null) =>
  avatarId ? `/avatars/${userId}/${avatarId}` : undefined;

export const currentStatus = (status: Status | null) =>
  status && (!status.expiresAt || status.expiresAt > new Date()) ? status : null;

export const nameLookup =
  (members: ReadonlyMap<string, Pick<Member, 'name'>>, fallback: string) => (userId: string) =>
    members.get(userId)?.name ?? fallback;
