import { memberKind } from '../../auth/actor.ts';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  channelMembers,
  channels,
  members as table,
  users,
  workspaces,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { authenticated, human } from '../../orpc/base.ts';
import { Profile, profileColumns, withProfile } from '../users/profile.ts';
import { Role } from '../../auth/roles.ts';
import { requireMember } from '../workspaces/access.ts';

const rank = { member: 1, admin: 2, owner: 3 } satisfies Record<Role, number>;

const Member = z.object({
  userId: z.uuid(),
  kind: z.enum(['human', 'bot']),
  name: z.string(),
  email: z.string().nullable(),
  role: Role,
  ...Profile.shape,
});

const Target = z.object({ workspaceId: z.uuid(), userId: z.uuid() });

type Membership = { userId: string; role: Role; kind: 'human' | 'bot' };

export const members = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/members',
        summary: 'List members',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.array(Member))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const rows = await context.db
        .select({
          userId: users.id,
          kind: memberKind,
          name: users.name,
          email: users.email,
          role: table.role,
          ...profileColumns,
        })
        .from(table)
        .innerJoin(users, eq(users.id, table.userId))
        .where(eq(table.workspaceId, input.workspaceId))
        .orderBy(asc(users.name));
      const now = new Date();
      return rows.map((row) => withProfile(row, now));
    }),

  updateRole: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/workspaces/{workspaceId}/members/{userId}',
        summary: "Change a member's role",
      }),
    )
    .input(Target.extend({ role: Role }))
    .output(Member.pick({ userId: true, role: true }))
    .handler(({ input, context }) =>
      context.events.write(context.actor.id, async (tx, emit) => {
        const { actor, target, owners } = await lock(
          tx,
          input.workspaceId,
          context.actor.id,
          input.userId,
        );
        if (target.kind === 'bot')
          throw new ORPCError('BAD_REQUEST', { message: 'Bots are always members' });
        requireAuthority(actor, target);
        if (rank[input.role] > rank[actor.role])
          throw new ORPCError('FORBIDDEN', { message: 'Cannot grant a role above your own' });
        if (target.role === input.role) return { userId: target.userId, role: target.role };
        requireAnotherOwner(target, owners);

        await tx
          .update(table)
          .set({ role: input.role })
          .where(and(eq(table.workspaceId, input.workspaceId), eq(table.userId, target.userId)));
        emit(input.workspaceId, {
          type: 'member.role_changed',
          data: { userId: target.userId, from: target.role, to: input.role },
        });
        return { userId: target.userId, role: input.role };
      }),
    ),

  remove: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/workspaces/{workspaceId}/members/{userId}',
        summary: 'Remove a member',
      }),
    )
    .input(Target)
    .handler(async ({ input, context }) => {
      await context.events.write(context.actor.id, async (tx, emit) => {
        const { actor, target, owners } = await lock(
          tx,
          input.workspaceId,
          context.actor.id,
          input.userId,
        );
        if (target.kind === 'bot')
          throw new ORPCError('BAD_REQUEST', { message: 'Delete bots instead' });
        requireAuthority(actor, target);
        await removeMember(tx, emit, input.workspaceId, target, owners);
      });
      await context.revocations.endMembership(input.workspaceId, input.userId);
    }),

  leave: human
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/leave',
        summary: 'Leave a workspace',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .handler(async ({ input, context }) => {
      await context.events.write(context.actor.id, async (tx, emit) => {
        const { target, owners } = await lock(
          tx,
          input.workspaceId,
          context.actor.id,
          context.actor.id,
        );
        await removeMember(tx, emit, input.workspaceId, target, owners);
      });
      await context.revocations.endMembership(input.workspaceId, context.actor.id);
    }),
};

async function lock(tx: Database, workspaceId: string, actorId: string, userId: string) {
  await tx
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for('no key update');
  const rows: Membership[] = await tx
    .select({ userId: table.userId, role: table.role, kind: memberKind })
    .from(table)
    .innerJoin(users, eq(users.id, table.userId))
    .where(
      and(
        eq(table.workspaceId, workspaceId),
        or(inArray(table.userId, [actorId, userId]), eq(table.role, 'owner')),
      ),
    );

  const actor = rows.find((row) => row.userId === actorId);
  const target = rows.find((row) => row.userId === userId);
  if (!actor || !target) throw new ORPCError('NOT_FOUND');
  return { actor, target, owners: rows.filter((row) => row.role === 'owner').length };
}

function requireAuthority(actor: Membership, target: Membership) {
  const allowed =
    actor.userId === target.userId ||
    actor.role === 'owner' ||
    (actor.role === 'admin' && target.role === 'member');
  if (!allowed) throw new ORPCError('FORBIDDEN', { message: 'Not allowed to manage this member' });
}

function requireAnotherOwner(target: Membership, owners: number) {
  if (target.role === 'owner' && owners === 1) {
    throw new ORPCError('CONFLICT', { message: 'A workspace needs at least one owner' });
  }
}

async function removeMember(
  tx: Database,
  emit: Emit,
  workspaceId: string,
  target: Membership,
  owners: number,
) {
  requireAnotherOwner(target, owners);
  await tx
    .delete(table)
    .where(and(eq(table.workspaceId, workspaceId), eq(table.userId, target.userId)));
  await tx
    .delete(channelMembers)
    .where(
      and(
        eq(channelMembers.userId, target.userId),
        inArray(
          channelMembers.channelId,
          tx
            .select({ id: channels.id })
            .from(channels)
            .where(eq(channels.workspaceId, workspaceId)),
        ),
      ),
    );
  emit(workspaceId, { type: 'member.removed', data: { userId: target.userId } });
}
