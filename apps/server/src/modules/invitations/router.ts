import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { invitations as table, members, workspaces } from '@opencompany/db/schema';
import { generateToken, hashToken } from '../../auth/token.ts';
import { authenticated, human, procedure } from '../../orpc/base.ts';
import { requireManager } from '../workspaces/access.ts';

const day = 24 * 60 * 60 * 1000;

const InvitedRole = z.enum(['admin', 'member']);
const Token = z.object({ token: z.string().min(1).max(100) });

const Invitation = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  role: InvitedRole,
  createdBy: z.uuid().nullable(),
  expiresAt: z.date(),
  createdAt: z.date(),
});

const pending = and(isNull(table.acceptedAt), gt(table.expiresAt, sql`now()`));

const columns = {
  id: table.id,
  workspaceId: table.workspaceId,
  role: table.role,
  createdBy: table.createdBy,
  expiresAt: table.expiresAt,
  createdAt: table.createdAt,
};

export const invitations = {
  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/invitations',
        summary: 'Create an invitation',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        role: InvitedRole.default('member'),
        expiresInDays: z.number().int().min(1).max(30).default(7),
      }),
    )
    .output(Invitation.extend({ token: z.string() }))
    .handler(async ({ input, context }) => {
      await requireManager(context.db, input.workspaceId, context.actor.id);
      const token = generateToken();
      const [invitation] = await context.db
        .insert(table)
        .values({
          workspaceId: input.workspaceId,
          role: input.role,
          tokenHash: hashToken(token),
          createdBy: context.actor.id,
          expiresAt: new Date(Date.now() + input.expiresInDays * day),
        })
        .returning(columns);
      return { ...invitation!, token };
    }),

  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/invitations',
        summary: 'List pending invitations',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Invitation))
    .handler(async ({ input, context }) => {
      await requireManager(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select(columns)
        .from(table)
        .where(and(eq(table.workspaceId, input.workspaceId), pending))
        .orderBy(asc(table.createdAt));
    }),

  revoke: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/invitations/{invitationId}',
        summary: 'Revoke an invitation',
      }),
    )
    .input(z.object({ invitationId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const [invitation] = await context.db
        .select({ workspaceId: table.workspaceId })
        .from(table)
        .where(and(eq(table.id, input.invitationId), isNull(table.acceptedAt)));
      if (!invitation) throw new ORPCError('NOT_FOUND');
      await requireManager(context.db, invitation.workspaceId, context.actor.id);
      await context.db
        .delete(table)
        .where(and(eq(table.id, input.invitationId), isNull(table.acceptedAt)));
    }),

  preview: procedure
    .meta(
      openapi({
        method: 'POST',
        path: '/invitations/preview',
        summary: 'See where an invitation leads',
      }),
    )
    .input(Token)
    .output(
      z.object({
        workspace: z.object({ name: z.string(), slug: z.string() }),
        role: InvitedRole,
        expiresAt: z.date(),
      }),
    )
    .handler(async ({ input, context }) => {
      const [invitation] = await context.db
        .select({
          name: workspaces.name,
          slug: workspaces.slug,
          role: table.role,
          expiresAt: table.expiresAt,
        })
        .from(table)
        .innerJoin(workspaces, eq(workspaces.id, table.workspaceId))
        .where(and(eq(table.tokenHash, hashToken(input.token)), pending));
      if (!invitation)
        throw new ORPCError('NOT_FOUND', { message: 'Invitation is invalid or expired' });
      const { name, slug, role, expiresAt } = invitation;
      return { workspace: { name, slug }, role, expiresAt };
    }),

  accept: human
    .meta(
      openapi({
        method: 'POST',
        path: '/invitations/accept',
        summary: 'Join a workspace with an invitation',
      }),
    )
    .input(Token)
    .output(z.object({ workspaceId: z.uuid(), role: InvitedRole }))
    .handler(({ input, context }) =>
      context.events.write(context.actor.id, async (tx, emit) => {
        const [invitation] = await tx
          .update(table)
          .set({ acceptedBy: context.actor.id, acceptedAt: new Date() })
          .where(and(eq(table.tokenHash, hashToken(input.token)), pending))
          .returning({ id: table.id, workspaceId: table.workspaceId, role: table.role });
        if (!invitation)
          throw new ORPCError('NOT_FOUND', { message: 'Invitation is invalid or expired' });

        const { role } = invitation;
        const [member] = await tx
          .insert(members)
          .values({ workspaceId: invitation.workspaceId, userId: context.actor.id, role })
          .onConflictDoNothing()
          .returning({ userId: members.userId });
        if (!member) throw new ORPCError('CONFLICT', { message: 'Already a member' });

        emit(invitation.workspaceId, {
          type: 'member.joined',
          data: { userId: context.actor.id, role, invitationId: invitation.id },
        });
        return { workspaceId: invitation.workspaceId, role };
      }),
    ),
};
