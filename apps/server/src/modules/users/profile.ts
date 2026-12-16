import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { members, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';

const Status = z.object({
  emoji: z.string().nullable(),
  text: z.string(),
  expiresAt: z.date().nullable(),
});

export const Profile = z.object({
  avatarId: z.uuid().nullable(),
  status: Status.nullable(),
  timeZone: z.string().nullable(),
});

export const profileColumns = {
  avatar: users.avatar,
  statusEmoji: users.statusEmoji,
  statusText: users.statusText,
  statusExpiresAt: users.statusExpiresAt,
  timeZone: users.timeZone,
};

type ProfileRow = {
  avatar: { id: string } | null;
  statusEmoji: string | null;
  statusText: string | null;
  statusExpiresAt: Date | null;
  timeZone: string | null;
};

export function withProfile<Row extends ProfileRow>(
  { avatar, statusEmoji, statusText, statusExpiresAt, timeZone, ...rest }: Row,
  now = new Date(),
): Omit<Row, keyof ProfileRow> & z.infer<typeof Profile> {
  const set = statusEmoji !== null || statusText !== null;
  const current = statusExpiresAt === null || statusExpiresAt > now;
  return {
    ...rest,
    avatarId: avatar?.id ?? null,
    timeZone,
    status:
      set && current
        ? { emoji: statusEmoji, text: statusText ?? '', expiresAt: statusExpiresAt }
        : null,
  };
}

export async function timeZoneOf(db: Database, userId: string) {
  const [user] = await db
    .select({ timeZone: users.timeZone })
    .from(users)
    .where(eq(users.id, userId));
  return user?.timeZone ?? 'UTC';
}

export async function announceProfile(tx: Database, emit: Emit, userId: string) {
  const memberships = await tx
    .select({ workspaceId: members.workspaceId })
    .from(members)
    .where(eq(members.userId, userId));
  for (const { workspaceId } of memberships)
    emit(workspaceId, { type: 'member.updated', data: { userId } });
}
