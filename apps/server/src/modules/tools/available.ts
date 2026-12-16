import { asc, eq, inArray } from 'drizzle-orm';
import { botManifests, bots, channelMembers, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Role } from '../../auth/roles.ts';
import { Manifest, type Surface, type Tool } from '../bots/manifest.ts';
import { isManagerRole } from '../workspaces/access.ts';

export async function botsWithManifests(db: Database, botIds: string[]) {
  if (botIds.length === 0) return [];
  const rows = await db
    .select({
      id: bots.userId,
      name: users.name,
      workspaceId: bots.workspaceId,
      manifest: botManifests.manifest,
    })
    .from(bots)
    .innerJoin(users, eq(users.id, bots.userId))
    .innerJoin(botManifests, eq(botManifests.id, bots.manifestId))
    .where(inArray(bots.userId, botIds))
    .orderBy(asc(users.name));
  return rows.map((row) => ({ ...row, manifest: Manifest.parse(row.manifest) }));
}

/** Bots grant tools and buttons to admins or members; owners count as admins. */
export const toolRole = (role: Role) => (isManagerRole(role) ? 'admin' : 'member');

export function allowedFor(tool: Tool, role: Role, surface: Surface) {
  if (!tool.surfaces.includes(surface)) return false;
  return !tool.who || tool.who.roles.includes(toolRole(role));
}

export async function channelBots(db: Database, channelId: string) {
  const rows = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .innerJoin(bots, eq(bots.userId, channelMembers.userId))
    .where(eq(channelMembers.channelId, channelId));
  return rows.map(({ userId }) => userId);
}

export async function workspaceBots(db: Database, workspaceId: string) {
  const rows = await db
    .select({ userId: bots.userId })
    .from(bots)
    .where(eq(bots.workspaceId, workspaceId));
  return rows.map(({ userId }) => userId);
}
