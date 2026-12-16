import { eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { users as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { Actor, MemberKind, memberKind } from '../../auth/actor.ts';
import { Emoji } from '../../lib/emoji.ts';
import { PersonName } from '../../lib/text.ts';
import { authenticated } from '../../orpc/base.ts';
import { replaceAvatar, storeImage } from './avatar.ts';
import { announceProfile, Profile, profileColumns, withProfile } from './profile.ts';

const TimeZone = z.string().refine((name) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}, 'Use an IANA time zone such as Asia/Seoul');

const Me = Actor.extend({
  kind: MemberKind,
  ...Profile.shape,
  timeZoneAutomatic: z.boolean(),
});

const StatusInput = z
  .object({
    emoji: Emoji.nullable(),
    text: z.string().trim().max(100),
    expiresAt: z.coerce.date().nullable(),
  })
  .refine(
    (status) => status.emoji !== null || status.text !== '',
    'Pick an emoji or write a status',
  )
  .refine(
    (status) => !status.expiresAt || status.expiresAt > new Date(),
    'Pick a time in the future',
  );

async function findMe(db: Database, userId: string) {
  const [user] = await db
    .select({
      id: table.id,
      kind: memberKind,
      name: table.name,
      email: table.email,
      timeZoneAutomatic: table.timeZoneAutomatic,
      ...profileColumns,
    })
    .from(table)
    .where(eq(table.id, userId));
  if (!user) throw new ORPCError('UNAUTHORIZED');
  return withProfile(user);
}

export const users = {
  me: authenticated
    .meta(openapi({ method: 'GET', path: '/users/me', summary: 'Get the signed-in user' }))
    .output(Me)
    .handler(({ context }) => findMe(context.db, context.actor.id)),

  updateProfile: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/users/me',
        summary: 'Change your name, status or time zone',
        description:
          'Send `status: null` to clear it. `timeZone` is an IANA name such as Asia/Seoul. Set `timeZoneAutomatic: false` to keep the web app from replacing it with the device time zone.',
      }),
    )
    .input(
      z.object({
        name: PersonName.optional(),
        status: StatusInput.nullable().optional(),
        timeZone: TimeZone.optional(),
        timeZoneAutomatic: z.boolean().optional(),
      }),
    )
    .output(Me)
    .handler(async ({ input, context }) => {
      const status =
        input.status === undefined
          ? {}
          : {
              statusEmoji: input.status?.emoji ?? null,
              statusText: input.status?.text || null,
              statusExpiresAt: input.status?.expiresAt ?? null,
            };
      await context.events.write(context.actor.id, async (tx, emit) => {
        await tx
          .update(table)
          .set({
            ...(input.name && { name: input.name }),
            ...(input.timeZone && { timeZone: input.timeZone }),
            ...(input.timeZoneAutomatic !== undefined && {
              timeZoneAutomatic: input.timeZoneAutomatic,
            }),
            ...status,
          })
          .where(eq(table.id, context.actor.id));
        await announceProfile(tx, emit, context.actor.id);
      });
      return findMe(context.db, context.actor.id);
    }),

  setAvatar: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/users/me/avatar',
        summary: 'Set your avatar',
        description: 'A PNG, JPEG, WebP or GIF image up to 2 MB, sent as multipart form data.',
      }),
    )
    .input(z.object({ file: z.file() }))
    .output(Me)
    .handler(async ({ input, context }) => {
      const avatar = await storeImage(context, input.file);
      await replaceAvatar(context, context.actor.id, context.actor.id, avatar);
      return findMe(context.db, context.actor.id);
    }),

  removeAvatar: authenticated
    .meta(openapi({ method: 'DELETE', path: '/users/me/avatar', summary: 'Remove your avatar' }))
    .output(Me)
    .handler(async ({ context }) => {
      await replaceAvatar(context, context.actor.id, context.actor.id, null);
      return findMe(context.db, context.actor.id);
    }),
};
