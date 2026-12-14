import { randomUUIDv7 } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { users as table } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { Actor } from '../../auth/actor.ts';
import { Emoji } from '../../lib/emoji.ts';
import { authenticated } from '../../orpc/base.ts';
import type { Services } from '../../services.ts';
import { announceProfile, Profile, profileColumns, withProfile } from './profile.ts';

const Me = Actor.extend(Profile.shape);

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

const avatarTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const avatarMaxBytes = 2 * 1024 * 1024;

async function findMe(db: Database, userId: string) {
  const [user] = await db
    .select({
      id: table.id,
      kind: table.kind,
      name: table.name,
      email: table.email,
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
        summary: 'Change your name or status',
        description: 'Send `status: null` to clear it.',
      }),
    )
    .input(
      z.object({
        name: z.string().trim().min(1).max(80).optional(),
        status: StatusInput.nullable().optional(),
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
          .set({ ...(input.name && { name: input.name }), ...status })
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
      const contentType = input.file.type.split(';')[0]!.trim().toLowerCase();
      if (!avatarTypes.has(contentType))
        throw new ORPCError('BAD_REQUEST', { message: 'Use a PNG, JPEG, WebP or GIF image' });
      if (input.file.size === 0 || input.file.size > avatarMaxBytes)
        throw new ORPCError('PAYLOAD_TOO_LARGE', { message: 'Use an image up to 2 MB' });

      const avatar = { id: randomUUIDv7(), contentType, size: input.file.size };
      await context.storage.put({ ...avatar, name: 'avatar' }, input.file);
      await replaceAvatar(context, context.actor.id, avatar);
      return findMe(context.db, context.actor.id);
    }),

  removeAvatar: authenticated
    .meta(openapi({ method: 'DELETE', path: '/users/me/avatar', summary: 'Remove your avatar' }))
    .output(Me)
    .handler(async ({ context }) => {
      await replaceAvatar(context, context.actor.id, null);
      return findMe(context.db, context.actor.id);
    }),
};

type Avatar = { id: string; contentType: string; size: number };

async function replaceAvatar(services: Services, userId: string, avatar: Avatar | null) {
  const previous = await services.events.write(userId, async (tx, emit) => {
    const [current] = await tx
      .select({ avatar: table.avatar })
      .from(table)
      .where(eq(table.id, userId))
      .for('update');
    await tx.update(table).set({ avatar }).where(eq(table.id, userId));
    await announceProfile(tx, emit, userId);
    return current?.avatar ?? null;
  });
  if (previous)
    await services.storage.delete(previous.id).catch((error: unknown) => {
      services.logger.warn({ err: error, avatarId: previous.id }, 'failed to delete old avatar');
    });
}
