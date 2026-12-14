import { auditLogs, type JsonObject } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

export type AuditEntry = {
  workspaceId: string;
  actorId: string | null;
  botId?: string | null;
  action: string;
  target?: JsonObject;
};

export async function audit(db: Database, entry: AuditEntry) {
  await db
    .insert(auditLogs)
    .values({ ...entry, botId: entry.botId ?? null, target: entry.target ?? {} });
}

export function targetOf(input: unknown): JsonObject {
  if (!input || typeof input !== 'object') return {};
  return Object.fromEntries(
    Object.entries(input).filter(
      ([key, value]) => key.endsWith('Id') && typeof value === 'string',
    ) as [string, string][],
  );
}
