import { and, desc, eq, gt, ne } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { oauthConnections, sessions, userIdentities, users } from '@opencompany/db/schema';
import { hashPassword, verifyPassword } from '../../auth/password.ts';
import { deleteSessions } from '../../auth/sessions.ts';
import { signedIn } from '../../orpc/base.ts';

const Session = z.object({
  id: z.uuid(),
  userAgent: z.string().nullable(),
  createdAt: z.date(),
  lastSeenAt: z.date(),
  current: z.boolean(),
});

function otherSessions(userId: string, currentId: string) {
  return and(eq(sessions.userId, userId), ne(sessions.id, currentId));
}

export const account = {
  changePassword: signedIn
    .meta(
      openapi({
        method: 'PUT',
        path: '/users/me/password',
        summary: 'Change or set your password',
        description:
          'Signs you out everywhere else and disconnects connected apps. An account that signs in only with Google sets its first password without `currentPassword`.',
      }),
    )
    .input(
      z.object({
        currentPassword: z.string().max(256).optional(),
        newPassword: z.string().min(10).max(256),
      }),
    )
    .handler(async ({ input, context }) => {
      const [user] = await context.db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, context.actor.id));
      const valid = user?.passwordHash
        ? await verifyPassword(input.currentPassword ?? '', user.passwordHash)
        : user !== undefined;
      if (!valid)
        throw new ORPCError('BAD_REQUEST', { message: 'Your current password is not right' });
      const passwordHash = await hashPassword(input.newPassword);
      const ended = await context.db.transaction(async (tx) => {
        await tx.update(users).set({ passwordHash }).where(eq(users.id, context.actor.id));
        await tx.delete(oauthConnections).where(eq(oauthConnections.userId, context.actor.id));
        return deleteSessions(tx, otherSessions(context.actor.id, context.actor.sessionId));
      });
      await context.revocations.endSessions(ended);
    }),

  signInMethods: signedIn
    .meta(
      openapi({
        method: 'GET',
        path: '/users/me/sign-in-methods',
        summary: 'List how you can sign in',
      }),
    )
    .output(
      z.object({
        password: z.boolean(),
        google: z.object({ email: z.string() }).nullable(),
      }),
    )
    .handler(async ({ context }) => {
      const [user] = await context.db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, context.actor.id));
      const [google] = await context.db
        .select({ email: userIdentities.email })
        .from(userIdentities)
        .where(
          and(eq(userIdentities.userId, context.actor.id), eq(userIdentities.provider, 'google')),
        );
      return { password: Boolean(user?.passwordHash), google: google ?? null };
    }),

  disconnectGoogle: signedIn
    .meta(
      openapi({
        method: 'DELETE',
        path: '/users/me/sign-in-methods/google',
        summary: 'Stop signing in with Google',
      }),
    )
    .handler(async ({ context }) => {
      const [user] = await context.db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, context.actor.id));
      if (!user?.passwordHash)
        throw new ORPCError('BAD_REQUEST', {
          message: 'Set a password first, so you can still sign in',
        });
      await context.db
        .delete(userIdentities)
        .where(
          and(eq(userIdentities.userId, context.actor.id), eq(userIdentities.provider, 'google')),
        );
    }),

  sessions: signedIn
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

  signOutSession: signedIn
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
      const ended = await deleteSessions(
        context.db,
        and(eq(sessions.id, input.sessionId), eq(sessions.userId, context.actor.id)),
      );
      await context.revocations.endSessions(ended);
    }),

  signOutOtherSessions: signedIn
    .meta(
      openapi({
        method: 'DELETE',
        path: '/users/me/sessions',
        summary: 'Sign out every other device',
      }),
    )
    .handler(async ({ context }) => {
      await context.revocations.endSessions(
        await deleteSessions(context.db, otherSessions(context.actor.id, context.actor.sessionId)),
      );
    }),
};
