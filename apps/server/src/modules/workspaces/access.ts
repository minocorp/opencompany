import { and, eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { members } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { z } from 'zod';

export const Role = z.enum(['owner', 'admin', 'member']);

export type Role = z.infer<typeof Role>;

export async function requireMember(db: Database, workspaceId: string, userId: string) {
  const [membership] = await db
    .select({ role: members.role })
    .from(members)
    .where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)));
  if (!membership) throw new ORPCError('NOT_FOUND');
  return membership.role;
}

export async function requireManager(db: Database, workspaceId: string, userId: string) {
  const role = await requireMember(db, workspaceId, userId);
  if (role === 'member')
    throw new ORPCError('FORBIDDEN', { message: 'Only owners and admins can do this' });
}

export async function requireWorkspaceMember(
  db: Database,
  workspaceId: string,
  userId: string,
  message: string,
) {
  const [membership] = await db
    .select({ userId: members.userId })
    .from(members)
    .where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)));
  if (!membership) throw new ORPCError('BAD_REQUEST', { message });
}
