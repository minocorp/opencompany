import { gt, lt } from 'drizzle-orm';
import { z } from 'zod';
import { Ui } from '@opencompany/protocol/catalog';
import { ephemeralMessages } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { storedJson, toolUseOf, ToolUse } from '../messages/model.ts';

const lifetime = 24 * 3600_000;

export const Ephemeral = z.object({
  id: z.uuid(),
  channelId: z.uuid(),
  threadId: z.uuid().nullable(),
  authorId: z.uuid(),
  toolUse: ToolUse.nullable(),
  body: z.string(),
  ui: Ui.nullable().catch(null),
  createdAt: z.date(),
});

export type Ephemeral = z.infer<typeof Ephemeral>;

export const ephemeralColumns = {
  id: ephemeralMessages.id,
  channelId: ephemeralMessages.channelId,
  threadId: ephemeralMessages.threadId,
  authorId: ephemeralMessages.authorId,
  toolUse: toolUseOf(ephemeralMessages.callId),
  body: ephemeralMessages.body,
  ui: storedJson<Ui>(ephemeralMessages.ui),
  createdAt: ephemeralMessages.createdAt,
};

export const isCurrent = () => gt(ephemeralMessages.createdAt, new Date(Date.now() - lifetime));

export async function purgeEphemerals(db: Database) {
  await db
    .delete(ephemeralMessages)
    .where(lt(ephemeralMessages.createdAt, new Date(Date.now() - lifetime)));
}
