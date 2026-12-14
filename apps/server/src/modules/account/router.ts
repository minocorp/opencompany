import { and, desc, eq, gt, ne } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { sessions, users } from '@opencompany/db/schema';
import { hashPassword, verifyPassword } from '../../auth/password.ts';
import { human } from '../../orpc/base.ts';

const Session = z.object({
  id: z.uuid(),
  userAgent: z.string().nullable(),
  createdAt: z.date(),
  lastSeenAt: z.date(),
  current: z.boolean(),
});

function otherSessions(userId: string, currentId: string | null) {
  return currentId
    ? and(eq(sessions.userId, userId), ne(sessions.id, currentId))
    : eq(sessions.userId, userId);
}

export const account = {
  changePassword: human
    .meta(
      openapi({
        method: 'PUT',
        path: '/users/me/password',
        summary: 'Change your password',
        description: 'Signs you out everywhere else.',
      }),
    )
    .input(
      z.object({
        currentPassword: z.string().max(256),
        newPassword: z.string().min(10).max(256),
      }),
    )
    .handler(async ({ input, context }) => {
      const [user] = await context.db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, context.actor.id));
      if (!user?.passwordHash || !(await verifyPassword(input.currentPassword, user.passwordHash)))
        throw new ORPCError('BAD_REQUEST', { message: 'Your current password is not right' });
      const passwordHash = await hashPassword(input.newPassword);
      await context.db.transaction(async (tx) => {
        await tx.update(users).set({ passwordHash }).where(eq(users.id, context.actor.id));
        await tx.delete(sessions).where(otherSessions(context.actor.id, context.actor.sessionId));
      });
    }),

  sessions: human
    .meta(
      openapi({
        method: 'GET',
        path: '/users/me/sessions',
        summary: 'List where you are signed in',
      }),
    )
    .output(z.array(Session))
    .handler(async ({ context }) => {
      const rows = await context.db
        .select({
          id: sessions.id,
          userAgent: sessions.userAgent,
          createdAt: sessions.createdAt,
          lastSeenAt: sessions.lastSeenAt,
        })
        .from(sessions)
        .where(and(eq(sessions.userId, context.actor.id), gt(sessions.expiresAt, new Date())))
        .orderBy(desc(sessions.lastSeenAt));
      return rows.map((row) => ({ ...row, current: row.id === context.actor.sessionId }));
    }),

  signOutSession: human
    .meta(
      openapi({
        method: 'DELETE',
        path: '/users/me/sessions/{sessionId}',
        summary: 'Sign out one device',
      }),
    )
    .input(z.object({ sessionId: z.uuid() }))
    .handler(async ({ input, context }) => {
      if (input.sessionId === context.actor.sessionId)
        throw new ORPCError('BAD_REQUEST', { message: 'Sign out of this device from the menu' });
      await context.db
        .delete(sessions)
        .where(and(eq(sessions.id, input.sessionId), eq(sessions.userId, context.actor.id)));
    }),

  signOutOtherSessions: human
    .meta(
      openapi({
        method: 'DELETE',
        path: '/users/me/sessions',
        summary: 'Sign out every other device',
      }),
    )
    .handler(async ({ context }) => {
      await context.db
        .delete(sessions)
        .where(otherSessions(context.actor.id, context.actor.sessionId));
    }),
};
