import { eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { botManifests, bots } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { requireManager, requireMember } from '../workspaces/access.ts';
import { Manifest } from './manifest.ts';

export async function workspaceOf(db: Database, botId: string) {
  const [bot] = await db
    .select({ workspaceId: bots.workspaceId })
    .from(bots)
    .where(eq(bots.userId, botId));
  if (!bot) throw new ORPCError('NOT_FOUND');
  return bot.workspaceId;
}

export async function requireManagedBot(db: Database, botId: string, userId: string) {
  const workspaceId = await workspaceOf(db, botId);
  await requireManager(db, workspaceId, userId);
  return workspaceId;
}

export async function requireVisibleBot(db: Database, botId: string, userId: string) {
  await requireMember(db, await workspaceOf(db, botId), userId);
}

export async function approvedManifestOf(db: Database, botId: string) {
  const [row] = await db
    .select({ workspaceId: bots.workspaceId, manifest: botManifests.manifest })
    .from(bots)
    .leftJoin(botManifests, eq(botManifests.id, bots.manifestId))
    .where(eq(bots.userId, botId));
  if (!row) return null;
  return {
    workspaceId: row.workspaceId,
    manifest: row.manifest ? Manifest.parse(row.manifest) : null,
  };
}
