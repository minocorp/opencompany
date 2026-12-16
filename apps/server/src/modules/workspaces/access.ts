import { and, eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { members } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Role } from '../../auth/roles.ts';

export const isManagerRole = (role: Role) => role === 'owner' || role === 'admin';

export async function roleIn(db: Database, workspaceId: string, userId: string) {
  const [membership] = await db
    .select({ role: members.role })
    .from(members)
    .where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)));
  return membership?.role;
}

export async function requireMember(db: Database, workspaceId: string, userId: string) {
  const role = await roleIn(db, workspaceId, userId);
  if (!role) throw new ORPCError('NOT_FOUND');
  return role;
}

export async function requireManager(db: Database, workspaceId: string, userId: string) {
  const role = await requireMember(db, workspaceId, userId);
  if (!isManagerRole(role))
    throw new ORPCError('FORBIDDEN', { message: 'Only owners and admins can do this' });
}

export function requireOwnerOrManager(
  ownerId: string | null,
  userId: string,
  role: Role,
  message: string,
) {
  if (ownerId !== userId && !isManagerRole(role)) throw new ORPCError('FORBIDDEN', { message });
}

export async function requireWorkspaceMember(
  db: Database,
  workspaceId: string,
  userId: string,
  message: string,
) {
  if (!(await roleIn(db, workspaceId, userId))) throw new ORPCError('BAD_REQUEST', { message });
}
