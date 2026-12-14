import { z } from 'zod';
import { ephemeralMessages } from '@opencompany/db/schema';
import { invocationOf, InvocationSummary } from '../messages/model.ts';

export const Ephemeral = z.object({
  id: z.uuid(),
  channelId: z.uuid(),
  threadId: z.uuid().nullable(),
  authorId: z.uuid(),
  invocation: InvocationSummary.nullable(),
  body: z.string(),
  createdAt: z.date(),
});

export const ephemeralColumns = {
  id: ephemeralMessages.id,
  channelId: ephemeralMessages.channelId,
  threadId: ephemeralMessages.threadId,
  authorId: ephemeralMessages.authorId,
  invocation: invocationOf(ephemeralMessages.invocationId),
  body: ephemeralMessages.body,
  createdAt: ephemeralMessages.createdAt,
};
