import { and, eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { members, type JsonObject } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { requireChannel } from '../channels/access.ts';
import { requireIssue } from '../issues/access.ts';
import type { InputSchema } from '../bots/manifest.ts';

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

export async function checkArguments(
  db: Database,
  schema: InputSchema,
  given: JsonObject,
  scope: { workspaceId: string; userId: string },
): Promise<JsonObject> {
  const parsed = z.fromJSONSchema(schema as z.core.JSONSchema.JSONSchema).safeParse(given);
  if (!parsed.success) throw invalid(z.prettifyError(parsed.error));
  const checked = parsed.data as JsonObject;
  for (const [name, property] of Object.entries(schema.properties)) {
    const format = (property as { format?: string } | null)?.format;
    const value = checked[name];
    if (typeof value !== 'string') continue;
    if (format === 'opencompany.user') await requireUser(db, value, scope.workspaceId, name);
    if (format === 'opencompany.channel') {
      const channel = await requireChannel(db, value, scope.userId).catch(() => null);
      if (channel?.workspaceId !== scope.workspaceId)
        throw invalid(`${name} is not a channel here`);
    }
    if (format === 'opencompany.issue') {
      const issue = await requireIssue(db, value, scope.userId).catch(() => null);
      if (issue?.workspaceId !== scope.workspaceId) throw invalid(`${name} is not an issue here`);
    }
  }
  return checked;
}

async function requireUser(db: Database, userId: string, workspaceId: string, name: string) {
  if (!z.uuid().safeParse(userId).success) throw invalid(`${name} must be a person`);
  const [member] = await db
    .select({ userId: members.userId })
    .from(members)
    .where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)));
  if (!member) throw invalid(`${name} is not in this workspace`);
}
